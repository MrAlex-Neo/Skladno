#include "shelf_stitch.hpp"

#include <algorithm>
#include <cmath>
#include <functional>
#include <limits>
#include <opencv2/opencv.hpp>
#include <utility>

namespace shelf {
namespace {

using cv::Mat;
using cv::Matx33d;
using cv::Point2d;
using cv::Vec3d;

constexpr double kDetectHeight = 1600;   // на этой высоте ищем совпадения
constexpr double kOutputHeight = 2200;   // высота снимка в итоговом фото
constexpr double kMaxPixels = 16e6;      // предел итогового фото, чтобы хватило памяти
constexpr double kMaxSide = 8000;        // длиннее не каждый телефон покажет
constexpr double kInlier = 0.012;        // допуск совпадения, радианы
constexpr int kMinInliers = 25;
constexpr int kBands = 5;
constexpr double kMinAgreement = 0.55;    // проход вдоль полки: ниже соседние снимки считаются несовпавшими

struct View {
  int w = 0, h = 0;                 // размер на высоте kDetectHeight
  std::vector<cv::KeyPoint> points;
  Mat descriptors;
  Matx33d R = Matx33d::eye();       // мир → камера
};

struct Pair {
  int a, b;
  std::vector<Point2d> pa, pb;      // от центра снимка
  Matx33d R;                        // a → b
};

Vec3d ray(const Point2d& p, double f) { return cv::normalize(Vec3d(p.x, p.y, f)); }

Matx33d kabsch(const std::vector<Vec3d>& a, const std::vector<Vec3d>& b, const std::vector<int>& idx) {
  Matx33d H = Matx33d::zeros();
  for (int i : idx) H += b[i] * a[i].t();
  Matx33d U, Vt;
  cv::Vec3d w;
  cv::SVD::compute(H, w, U, Vt);
  Matx33d D = Matx33d::eye();
  D(2, 2) = cv::determinant(U * Vt) < 0 ? -1 : 1;
  return U * D * Vt;
}

std::vector<int> inliers(const std::vector<Vec3d>& a, const std::vector<Vec3d>& b, const Matx33d& R) {
  std::vector<int> r;
  for (size_t i = 0; i < a.size(); i++)
    if (cv::norm(R * a[i] - b[i]) < kInlier) r.push_back((int)i);
  return r;
}

bool matchPair(const std::vector<View>& v, int ia, int ib, double f, Pair& out) {
  const View &A = v[ia], &B = v[ib];
  if (A.descriptors.rows < 2 || B.descriptors.rows < 2) return false;
  std::vector<std::vector<cv::DMatch>> knn;
  cv::BFMatcher(cv::NORM_L2).knnMatch(A.descriptors, B.descriptors, knn, 2);
  std::vector<Point2d> pa, pb;
  std::vector<Vec3d> ra, rb;
  for (auto& m : knn) {
    if (m.size() < 2 || m[0].distance >= 0.8f * m[1].distance) continue;
    auto p = A.points[m[0].queryIdx].pt, q = B.points[m[0].trainIdx].pt;
    pa.emplace_back(p.x - A.w / 2.0, p.y - A.h / 2.0);
    pb.emplace_back(q.x - B.w / 2.0, q.y - B.h / 2.0);
    ra.push_back(ray(pa.back(), f));
    rb.push_back(ray(pb.back(), f));
  }
  if ((int)ra.size() < kMinInliers) return false;
  cv::RNG rng(7);
  std::vector<int> best;
  for (int k = 0; k < 3000; k++) {
    int i = rng.uniform(0, (int)ra.size()), j = rng.uniform(0, (int)ra.size());
    if (i == j) continue;
    auto in = inliers(ra, rb, kabsch(ra, rb, {i, j}));
    if (in.size() > best.size()) best.swap(in);
  }
  for (int k = 0; k < 5 && best.size() >= 3; k++) best = inliers(ra, rb, kabsch(ra, rb, best));
  if ((int)best.size() < kMinInliers) return false;
  out.a = ia;
  out.b = ib;
  out.R = kabsch(ra, rb, best);
  // для уточнения хватает части точек, равномерно по списку
  const size_t stepBy = std::max<size_t>(1, best.size() / 250);
  for (size_t k = 0; k < best.size(); k += stepBy) {
    out.pa.push_back(pa[best[k]]);
    out.pb.push_back(pb[best[k]]);
  }
  return true;
}

Matx33d rodrigues(double x, double y, double z) {
  Matx33d R;
  cv::Rodrigues(Vec3d(x, y, z), R);
  return R;
}

// Совместно уточняет повороты всех снимков и фокусное расстояние. Возвращает медиану ошибки.
double refine(std::vector<View>& v, const std::vector<Pair>& pairs, double& f) {
  const int n = (int)v.size(), np = 1 + 3 * (n - 1);
  const double f0 = f;
  auto apply = [&](const Mat& x, std::vector<Matx33d>& R, double& ff) {
    ff = f0 * std::exp(x.at<double>(0));
    R.assign(1, v[0].R);
    for (int i = 1; i < n; i++)
      R.push_back(rodrigues(x.at<double>(3 * i - 2), x.at<double>(3 * i - 1), x.at<double>(3 * i)) * v[i].R);
  };
  int rows = 1;
  for (auto& p : pairs) rows += 3 * (int)p.pa.size();
  std::vector<double> errs;
  auto residual = [&](const Mat& x, const Mat* weights, Mat& r) {
    std::vector<Matx33d> R;
    double ff;
    apply(x, R, ff);
    r.create(rows, 1, CV_64F);
    int k = 0;
    errs.clear();
    for (auto& p : pairs) {
      const double s = 30 / std::sqrt((double)p.pa.size());
      const Matx33d Ra = R[p.a].t(), Rb = R[p.b].t();
      for (size_t i = 0; i < p.pa.size(); i++) {
        Vec3d d = (Ra * ray(p.pa[i], ff) - Rb * ray(p.pb[i], ff)) * ff;
        errs.push_back(cv::norm(d));
        for (int c = 0; c < 3; c++, k++) r.at<double>(k) = d[c] * s * (weights ? weights->at<double>(k) : 1);
      }
    }
    // фокусное из EXIF почти верное, далеко не отпускаем
    r.at<double>(k) = x.at<double>(0) * 200;
  };
  Mat x = Mat::zeros(np, 1, CV_64F), r, w = Mat::ones(rows, 1, CV_64F);
  double lambda = 1e-3;
  for (int it = 0; it < 25; it++) {
    residual(x, nullptr, r);
    for (size_t i = 0; i < errs.size(); i++) {  // выбросы весят меньше
      const double q = 1 / std::sqrt(std::sqrt(1 + errs[i] * errs[i] / 9));
      for (int c = 0; c < 3; c++) w.at<double>((int)i * 3 + c) = q;
    }
    residual(x, &w, r);
    const double cost = r.dot(r);
    Mat J(rows, np, CV_64F), r2;
    for (int j = 0; j < np; j++) {
      Mat x2 = x.clone();
      x2.at<double>(j) += 1e-6;
      residual(x2, &w, r2);
      Mat((r2 - r) / 1e-6).copyTo(J.col(j));
    }
    Mat A = J.t() * J, b = -J.t() * r, dx;
    bool better = false;
    for (int t = 0; t < 8 && !better; t++) {
      Mat D = A.clone();
      for (int j = 0; j < np; j++) D.at<double>(j, j) *= 1 + lambda;
      cv::solve(D, b, dx, cv::DECOMP_SVD);
      Mat x2 = x + dx;
      residual(x2, &w, r2);
      if (r2.dot(r2) < cost) {
        x = x2;
        lambda *= 0.3;
        better = true;
      } else {
        lambda *= 5;
      }
    }
    if (!better || cv::norm(dx) < 1e-7) break;
  }
  residual(x, nullptr, r);
  std::vector<Matx33d> R;
  apply(x, R, f);
  for (int i = 0; i < n; i++) v[i].R = R[i];
  std::nth_element(errs.begin(), errs.begin() + errs.size() / 2, errs.end());
  return errs[errs.size() / 2];
}

// Ставит фото ровно: вертикаль по датчикам, взгляд в середину.
void straighten(std::vector<View>& v, const std::vector<Photo>& photos) {
  Vec3d down(0, 0, 0);
  for (size_t i = 0; i < v.size(); i++) {
    Vec3d d(photos[i].down[0], photos[i].down[1], photos[i].down[2]);
    if (cv::norm(d) > 0.1) down += v[i].R.t() * cv::normalize(d);
  }
  if (cv::norm(down) < 0.1)
    for (auto& a : v) down += a.R.t() * Vec3d(0, 1, 0);
  down = cv::normalize(down);
  Vec3d fwd = v[v.size() / 2].R.t() * Vec3d(0, 0, 1);
  fwd = cv::normalize(fwd - down * fwd.dot(down));
  const Vec3d right = down.cross(fwd);
  const Matx33d W(right[0], right[1], right[2], down[0], down[1], down[2], fwd[0], fwd[1], fwd[2]);
  for (auto& a : v) a.R = a.R * W.t();
}

struct Warped {
  cv::Point tl;
  Mat image, mask;
};

cv::Rect2d extent(const View& v, double f, double yaw) {
  double x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  auto add = [&](double x, double y) {
    const Vec3d d = v.R.t() * Vec3d(x - v.w / 2.0, y - v.h / 2.0, f);
    double t = std::atan2(d[0], d[2]);
    while (t - yaw > CV_PI) t -= 2 * CV_PI;
    while (t - yaw < -CV_PI) t += 2 * CV_PI;
    const double q = d[1] / std::hypot(d[0], d[2]);
    x0 = std::min(x0, t), x1 = std::max(x1, t), y0 = std::min(y0, q), y1 = std::max(y1, q);
  };
  for (int k = 0; k <= 40; k++) {
    add(v.w * k / 40.0, 0), add(v.w * k / 40.0, v.h);
    add(0, v.h * k / 40.0), add(v.w, v.h * k / 40.0);
  }
  return {x0, y0, x1 - x0, y1 - y0};
}

// Переносит снимок на общую поверхность. dir даёт направление из камеры для точки поверхности.
template <class Dir>
Warped project(const Mat& src, double fs, cv::Rect area, const Dir& dir) {
  Warped o;
  o.tl = area.tl();
  const int W = area.width, H = area.height;
  Mat mx(H, W, CV_32F), my(H, W, CV_32F);
  const double cx = src.cols / 2.0, cy = src.rows / 2.0;
  o.mask = Mat::zeros(H, W, CV_8U);
  cv::parallel_for_({0, H}, [&](const cv::Range& range) {
    for (int y = range.start; y < range.end; y++) {
      for (int x = 0; x < W; x++) {
        const Vec3d c = dir(x + o.tl.x + 0.5, y + o.tl.y + 0.5);
        float sx = -1e4f, sy = -1e4f;
        if (c[2] > 0.05 * cv::norm(c)) {
          sx = (float)(fs * c[0] / c[2] + cx - 0.5);
          sy = (float)(fs * c[1] / c[2] + cy - 0.5);
          if (sx >= 1 && sy >= 1 && sx < src.cols - 2 && sy < src.rows - 2) o.mask.at<uchar>(y, x) = 255;
        }
        mx.at<float>(y, x) = std::min(std::max(sx, 0.f), src.cols - 1.f);
        my.at<float>(y, x) = std::min(std::max(sy, 0.f), src.rows - 1.f);
      }
    }
  });
  cv::remap(src, o.image, mx, my, cv::INTER_CUBIC, cv::BORDER_REPLICATE);
  return o;
}

cv::Rect pixelRect(cv::Rect2d e, double scale) {
  const cv::Point a((int)std::floor(e.x * scale), (int)std::floor(e.y * scale));
  return {a, cv::Point((int)std::ceil(e.br().x * scale), (int)std::ceil(e.br().y * scale))};
}

Warped warp(const Mat& src, const View& v, double f, double fo, double yaw) {
  return project(src, f * src.rows / v.h, pixelRect(extent(v, f, yaw), fo), [&](double x, double y) {
    const double t = x / fo;
    return v.R * Vec3d(std::sin(t), y / fo, std::cos(t));
  });
}

cv::Rect rectOf(const Warped& w) { return {w.tl, w.image.size()}; }

// Выравнивает яркость и оттенок соседних снимков.
void equalize(std::vector<Warped>& w) {
  const int n = (int)w.size();
  for (int c = 0; c < 3; c++) {
    std::vector<cv::Vec3d> eq;  // i, j, log(среднее i / среднее j)
    for (int i = 0; i + 1 < n; i++) {
      const cv::Rect o = rectOf(w[i]) & rectOf(w[i + 1]);
      if (o.empty()) continue;
      Mat a = w[i].image(o - w[i].tl), b = w[i + 1].image(o - w[i + 1].tl), m = w[i].mask(o - w[i].tl) & w[i + 1].mask(o - w[i + 1].tl);
      Mat ca, cb;
      cv::extractChannel(a, ca, c);
      cv::extractChannel(b, cb, c);
      m &= ca > 15, m &= ca < 240, m &= cb > 15, m &= cb < 240;  // без пересветов
      if (cv::countNonZero(m) < 500) continue;
      eq.emplace_back(i, i + 1, std::log(cv::mean(ca, m)[0] / cv::mean(cb, m)[0]));
    }
    Mat A = Mat::zeros((int)eq.size() + n, n, CV_64F), b = Mat::zeros((int)eq.size() + n, 1, CV_64F), g;
    for (int k = 0; k < (int)eq.size(); k++) {
      A.at<double>(k, (int)eq[k][0]) = 1;
      A.at<double>(k, (int)eq[k][1]) = -1;
      b.at<double>(k) = -eq[k][2];
    }
    for (int i = 0; i < n; i++) A.at<double>((int)eq.size() + i, i) = 0.15;  // не уводим общую яркость
    cv::solve(A, b, g, cv::DECOMP_SVD);
    for (int i = 0; i < n; i++) {
      Mat ch;
      cv::extractChannel(w[i].image, ch, c);
      ch.convertTo(ch, CV_8U, std::exp(std::min(std::max(g.at<double>(i), -0.5), 0.5)));
      cv::insertChannel(ch, w[i].image, c);
    }
  }
}

// Для каждой точки итогового фото выбирает один снимок. Граница идёт там, где снимки меньше всего отличаются.
// centers: где каждая камера смотрит прямо. Граница держится посередине между ними: там снимки
// видят полку под одинаковым углом. pull задаёт силу этого притяжения.
Mat chooseSeams(const std::vector<Warped>& w, cv::Rect canvas, const std::vector<double>& centers = {}, double pull = 0) {
  constexpr int S = 4;
  const cv::Size size(canvas.width / S + 1, canvas.height / S + 1);
  Mat label(size, CV_8U, cv::Scalar(255)), acc(size, CV_8UC3, cv::Scalar::all(0));
  for (int k = 0; k < (int)w.size(); k++) {
    Mat im(size, CV_8UC3, cv::Scalar::all(0)), ma = Mat::zeros(size, CV_8U);
    {
      Mat si, sm;
      cv::resize(w[k].image, si, {w[k].image.cols / S, w[k].image.rows / S}, 0, 0, cv::INTER_AREA);
      cv::resize(w[k].mask, sm, si.size(), 0, 0, cv::INTER_NEAREST);
      cv::Rect r(cv::Point((w[k].tl.x - canvas.x) / S, (w[k].tl.y - canvas.y) / S), si.size());
      const cv::Rect in = r & cv::Rect({0, 0}, size);
      si(in - r.tl()).copyTo(im(in));
      sm(in - r.tl()).copyTo(ma(in));
    }
    if (k > 0) {
      Mat both = (label != 255) & ma;
      cv::Rect o = cv::boundingRect(both);
      if (!o.empty()) {
        Mat ga, gb, d, dg;
        cv::absdiff(acc(o), im(o), d);
        Mat ka, kb;
        cv::cvtColor(acc(o), ka, cv::COLOR_BGR2GRAY);
        cv::cvtColor(im(o), kb, cv::COLOR_BGR2GRAY);
        cv::Sobel(ka, ga, CV_32F, 1, 0);
        cv::Sobel(kb, gb, CV_32F, 1, 0);
        cv::absdiff(ga, gb, dg);
        Mat cost(o.size(), CV_32F);
        for (int y = 0; y < o.height; y++)
          for (int x = 0; x < o.width; x++) {
            const auto& q = d.at<cv::Vec3b>(y, x);
            cost.at<float>(y, x) = both.at<uchar>(y + o.y, x + o.x) ? 2.f + q[0] + q[1] + q[2] + 0.5f * dg.at<float>(y, x) : 2000.f;
            if (pull > 0) {
              const double px = (x + o.x) * S + canvas.x;
              cost.at<float>(y, x) += (float)(pull * std::abs(std::abs(px - centers[k - 1]) - std::abs(px - centers[k])));
            }
          }
        cv::blur(cost, cost, {3, 3});
        Mat from(o.size(), CV_8S);
        for (int y = 1; y < o.height; y++)
          for (int x = 0; x < o.width; x++) {
            int s = 0;
            float m = cost.at<float>(y - 1, x);
            if (x > 0 && cost.at<float>(y - 1, x - 1) < m) m = cost.at<float>(y - 1, x - 1), s = -1;
            if (x + 1 < o.width && cost.at<float>(y - 1, x + 1) < m) m = cost.at<float>(y - 1, x + 1), s = 1;
            cost.at<float>(y, x) += m;
            from.at<schar>(y, x) = (schar)s;
          }
        cv::Point p;
        cv::minMaxLoc(cost.row(o.height - 1), nullptr, nullptr, &p);
        for (int y = o.height - 1, x = p.x; y >= 0; y--) {
          for (int q = 0; q < x; q++)
            if (both.at<uchar>(y + o.y, q + o.x)) ma.at<uchar>(y + o.y, q + o.x) = 0;  // левее границы остаётся прошлый снимок
          if (y > 0) x += from.at<schar>(y, x);
        }
      }
    }
    im.copyTo(acc, ma);
    label.setTo(k, ma);
  }
  return label;
}

int alignUp(int v) { return (v + (1 << kBands) - 1) >> kBands << kBands; }
int alignDown(int v) { return v >> kBands << kBands; }

Mat blend(std::vector<Warped>& w, const Mat& label, cv::Rect canvas, Mat& covered) {
  const cv::Size full(alignUp(canvas.width), alignUp(canvas.height));
  std::vector<Mat> acc(kBands + 1), sum(kBands + 1);
  for (int b = 0; b <= kBands; b++) {
    acc[b] = Mat::zeros(full.height >> b, full.width >> b, CV_32FC3);
    sum[b] = Mat::zeros(full.height >> b, full.width >> b, CV_32F);
  }
  covered = Mat::zeros(full, CV_8U);
  for (int k = 0; k < (int)w.size(); k++) {
    const cv::Rect r(w[k].tl - canvas.tl(), w[k].image.size());
    const cv::Point a(std::max(0, alignDown(r.x)), std::max(0, alignDown(r.y)));
    const cv::Point z(std::min(full.width, alignUp(r.br().x)), std::min(full.height, alignUp(r.br().y)));
    const cv::Rect roi(a, z);
    const cv::Rect in = r & roi;
    Mat im, ma = Mat::zeros(roi.size(), CV_8U);
    cv::copyMakeBorder(w[k].image(in - r.tl()), im, in.y - a.y, z.y - in.br().y, in.x - a.x, z.x - in.br().x, cv::BORDER_REPLICATE);
    w[k].mask(in - r.tl()).copyTo(ma(in - a));
    covered(roi) |= ma;
    // выбранная область этого снимка в полном размере
    Mat pick(roi.size(), CV_32F);
    {
      Mat l = (label == k), lf;
      l.convertTo(lf, CV_32F, 1 / 255.0);
      Mat mx(roi.size(), CV_32F), my(roi.size(), CV_32F);
      for (int y = 0; y < roi.height; y++)
        for (int x = 0; x < roi.width; x++) mx.at<float>(y, x) = (x + a.x + 0.5f) / 4 - 0.5f, my.at<float>(y, x) = (y + a.y + 0.5f) / 4 - 0.5f;
      cv::remap(lf, pick, mx, my, cv::INTER_LINEAR, cv::BORDER_REPLICATE);
      pick.setTo(0, ma == 0);
    }
    w[k].image.release();
    w[k].mask.release();
    Mat cur, weight = pick;
    im.convertTo(cur, CV_32FC3);
    for (int b = 0; b <= kBands; b++) {
      Mat next, band = cur;
      if (b < kBands) {
        Mat up;
        cv::pyrDown(cur, next);
        cv::pyrUp(next, up, cur.size());
        band = cur - up;
      }
      const cv::Rect t(roi.x >> b, roi.y >> b, roi.width >> b, roi.height >> b);
      Mat A = acc[b](t), S = sum[b](t);
      for (int y = 0; y < t.height; y++) {
        const auto* s = band.ptr<cv::Vec3f>(y);
        const float* q = weight.ptr<float>(y);
        auto* d = A.ptr<cv::Vec3f>(y);
        float* e = S.ptr<float>(y);
        for (int x = 0; x < t.width; x++) d[x] += s[x] * q[x], e[x] += q[x];
      }
      if (b < kBands) {
        Mat nw;
        cv::pyrDown(weight, nw);
        weight = nw;
        cur = next;
      }
    }
  }
  for (int b = 0; b <= kBands; b++)
    for (int y = 0; y < acc[b].rows; y++) {
      auto* d = acc[b].ptr<cv::Vec3f>(y);
      const float* e = sum[b].ptr<float>(y);
      for (int x = 0; x < acc[b].cols; x++) d[x] *= 1 / (e[x] + 1e-5f);
    }
  Mat cur = acc[kBands];
  for (int b = kBands - 1; b >= 0; b--) {
    Mat up;
    cv::pyrUp(cur, up, acc[b].size());
    up += acc[b];
    acc[b].release();
    cur = up;
  }
  Mat out;
  cur.convertTo(out, CV_8UC3);
  return out;
}

// Самый большой прямоугольник без пустых мест по краям.
cv::Rect innerRect(const Mat& covered) {
  constexpr int S = 8;
  Mat s;
  cv::erode(covered, s, Mat::ones(3, 3, CV_8U), {-1, -1}, 1, cv::BORDER_CONSTANT, 0);
  cv::resize(s, s, {covered.cols / S, covered.rows / S}, 0, 0, cv::INTER_AREA);
  s = s == 255;
  std::vector<int> h(s.cols + 1, 0);
  cv::Rect best;
  for (int y = 0; y < s.rows; y++) {
    std::vector<std::pair<int, int>> st;
    for (int x = 0; x <= s.cols; x++) {
      if (x < s.cols) h[x] = s.at<uchar>(y, x) ? h[x] + 1 : 0;
      int from = x;
      while (!st.empty() && st.back().second >= h[x]) {
        from = st.back().first;
        const cv::Rect r(from, y - st.back().second + 1, x - from, st.back().second);
        if (r.area() > best.area()) best = r;
        st.pop_back();
      }
      st.emplace_back(from, h[x]);
    }
  }
  return {best.x * S, best.y * S, best.width * S, best.height * S};
}

Mat load(const std::string& path, double height) {
  // JPEG умеет сразу читаться вдвое меньше: быстрее и меньше памяти
  Mat m = cv::imread(path, cv::IMREAD_REDUCED_COLOR_2);
  if (!m.empty() && m.rows < height) m = cv::imread(path, cv::IMREAD_COLOR);
  if (m.empty()) return m;
  if (m.rows > height) cv::resize(m, m, {(int)std::lround(m.cols * height / m.rows), (int)height}, 0, 0, cv::INTER_AREA);
  return m;
}

Result fail(const std::string& status, int photo = -1) {
  Result r;
  r.status = status;
  r.photo = photo;
  return r;
}

bool detect(const std::vector<Photo>& input, std::vector<View>& v, int& bad) {
  auto sift = cv::SIFT::create(5000, 3, 0.02);
  for (int i = 0; i < (int)v.size(); i++) {
    Mat im = load(input[i].path, kDetectHeight), g;
    if (im.empty()) {
      bad = i;
      return false;
    }
    cv::cvtColor(im, g, cv::COLOR_BGR2GRAY);
    v[i].w = g.cols, v[i].h = g.rows;
    sift->detectAndCompute(g, cv::noArray(), v[i].points, v[i].descriptors);
    for (int y = 0; y < v[i].descriptors.rows; y++) {  // RootSIFT: надёжнее на повторяющихся узорах
      Mat r = v[i].descriptors.row(y);
      r /= cv::sum(r)[0] + 1e-9;
      cv::sqrt(r, r);
    }
  }
  return true;
}

double focalPixels(double focal35, const View& v) { return (focal35 > 5 ? focal35 : 26) / 43.267 * std::hypot(v.w, v.h); }

// Наибольший масштаб, при котором фото помещается в пределы
double limitScale(double wanted, double w, double h) {
  return std::min({wanted, std::sqrt(kMaxPixels / (w * h)), kMaxSide / std::max(w, h)});
}

Result finish(std::vector<Warped>& w, const Mat& label, cv::Rect canvas, const std::string& outPath, Result result) {
  Mat covered;
  Mat out = blend(w, label, canvas, covered);
  const cv::Rect crop = innerRect(covered);
  if (crop.width < 100 || crop.height < 100) return fail("align_failed");
  out = out(crop);
  if (!cv::imwrite(outPath, out, {cv::IMWRITE_JPEG_QUALITY, 92})) return fail("write_failed");
  result.width = out.cols;
  result.height = out.rows;
  return result;
}

Result stitchTurn(const std::vector<Photo>& input, double focal35, const std::string& outPath) {
  const int n = (int)input.size();
  std::vector<View> v(n);
  int bad = -1;
  if (!detect(input, v, bad)) return fail("read_failed", bad);
  double f = focalPixels(focal35, v[0]);
  std::vector<Pair> pairs;
  for (int i = 0; i + 1 < n; i++) {
    Pair p;
    if (!matchPair(v, i, i + 1, f, p)) return fail("align_failed", i + 1);
    v[i + 1].R = p.R * v[i].R;
    pairs.push_back(p);
  }
  for (int i = 0; i + 2 < n; i++) {  // связь через один снимок, если она согласуется с соседними
    Pair p;
    if (matchPair(v, i, i + 2, f, p) && cv::norm(p.R - v[i + 2].R * v[i].R.t()) < 0.1) pairs.push_back(p);
  }
  for (auto& a : v) a.points.clear(), a.descriptors.release();
  Result result;
  result.error = refine(v, pairs, f);
  // При ходьбе вдоль полки ближние и дальние предметы смещаются по-разному, поворотом это не описать.
  if (result.error > 14) return fail("align_failed");
  straighten(v, input);

  // углы снимков без скачка через 180°
  std::vector<double> yaw(n);
  for (int i = 0; i < n; i++) {
    const Vec3d d = v[i].R.t() * Vec3d(0, 0, 1);
    yaw[i] = std::atan2(d[0], d[2]);
    if (i > 0) yaw[i] += 2 * CV_PI * std::round((yaw[i - 1] - yaw[i]) / (2 * CV_PI));
  }
  cv::Rect2d all;
  for (int i = 0; i < n; i++) all = i ? all | extent(v[i], f, yaw[i]) : extent(v[i], f, yaw[i]);
  const double fo = limitScale(f * kOutputHeight / v[0].h, all.width, all.height);

  std::vector<int> order(n);
  for (int i = 0; i < n; i++) order[i] = i;
  std::sort(order.begin(), order.end(), [&](int a, int b) { return yaw[a] < yaw[b]; });
  std::vector<Warped> w;
  cv::Rect canvas;
  for (int i : order) {
    Mat im = load(input[i].path, v[i].h * fo / f);
    if (im.empty()) return fail("read_failed", i);
    w.push_back(warp(im, v[i], f, fo, yaw[i]));
    canvas = w.size() == 1 ? rectOf(w[0]) : canvas | rectOf(w.back());
  }
  equalize(w);
  const Mat label = chooseSeams(w, canvas);
  return finish(w, label, canvas, outPath, result);
}

// ---------- Проход вдоль полки ----------
// Полка считается плоскостью. Оси: x вправо, y вниз, z от камеры к полке.
// Единица длины: расстояние от первого снимка до полки.

struct Pose {
  // поворот вправо, наклон вверх, наклон вбок, место камеры x и y, расстояние до полки
  double p[6] = {0, 0, 0, 0, 0, 1};
  Matx33d toWorld() const {
    const double cy = std::cos(p[0]), sy = std::sin(p[0]), cp = std::cos(p[1]), sp = std::sin(p[1]), cr = std::cos(p[2]), sr = std::sin(p[2]);
    return Matx33d(cy, 0, sy, 0, 1, 0, -sy, 0, cy) * Matx33d(1, 0, 0, 0, cp, -sp, 0, sp, cp) * Matx33d(cr, -sr, 0, sr, cr, 0, 0, 0, 1);
  }
};

struct ToPlane {
  Matx33d R;
  double x, y, d, f;
  ToPlane(const Pose& a, double f) : R(a.toWorld()), x(a.p[3]), y(a.p[4]), d(a.p[5]), f(f) {}
  Point2d operator()(const Point2d& q) const {
    const Vec3d v = R * Vec3d(q.x, q.y, f);
    const double t = d / std::max(v[2], 1e-3 * f);
    return {x + t * v[0], y + t * v[1]};
  }
};

struct FlatPair {
  int a, b;
  std::vector<Point2d> pa, pb;
};

struct Line {
  Point2d a, b;
  double length;
};

// Совпадения соседних снимков. Если камера следила за сдвигом, ищем только рядом с ожидаемым
// местом: иначе ряд одинаковых товаров легко принять со сдвигом на одну упаковку.
bool matchFlat(const std::vector<View>& v, int ia, int ib, double shift, FlatPair& out) {
  const View &A = v[ia], &B = v[ib];
  if (A.descriptors.rows < 2 || B.descriptors.rows < 2) return false;
  std::vector<cv::Point2f> pa, pb;
  if (std::isfinite(shift)) {
    const float rx = 0.06f * A.w, ry = 0.1f * A.h;
    std::vector<int> byX(B.points.size());
    for (size_t i = 0; i < byX.size(); i++) byX[i] = (int)i;
    std::sort(byX.begin(), byX.end(), [&](int i, int j) { return B.points[i].pt.x < B.points[j].pt.x; });
    std::vector<int> best(A.points.size(), -1);
    cv::parallel_for_({0, (int)A.points.size()}, [&](const cv::Range& range) {
      for (int i = range.start; i < range.end; i++) {
        const cv::Point2f q = A.points[i].pt - cv::Point2f((float)(shift * A.w), 0);
        auto it = std::lower_bound(byX.begin(), byX.end(), q.x - rx, [&](int j, float x) { return B.points[j].pt.x < x; });
        float d1 = 9, d2 = 9;
        int j1 = -1;
        for (; it != byX.end() && B.points[*it].pt.x <= q.x + rx; ++it) {
          const auto& p = B.points[*it].pt;
          if (std::abs(p.y - q.y) > ry) continue;
          const float d = (float)cv::norm(A.descriptors.row(i), B.descriptors.row(*it));
          if (d < d1) {
            if (j1 < 0 || cv::norm(B.points[j1].pt - p) > 2) d2 = d1;
            d1 = d, j1 = *it;
          } else if (d < d2 && cv::norm(B.points[j1].pt - p) > 2) {
            d2 = d;
          }
        }
        if (j1 >= 0 && d1 < 0.6f && d1 < 0.85f * d2) best[i] = j1;
      }
    });
    for (size_t i = 0; i < best.size(); i++)
      if (best[i] >= 0) pa.push_back(A.points[i].pt), pb.push_back(B.points[best[i]].pt);
  } else {
    std::vector<std::vector<cv::DMatch>> knn;
    cv::BFMatcher(cv::NORM_L2).knnMatch(A.descriptors, B.descriptors, knn, 2);
    for (auto& m : knn)
      if (m.size() == 2 && m[0].distance < 0.8f * m[1].distance) pa.push_back(A.points[m[0].queryIdx].pt), pb.push_back(B.points[m[0].trainIdx].pt);
  }
  if ((int)pa.size() < kMinInliers) return false;
  Mat mask;
  const Mat H = cv::findHomography(pa, pb, cv::USAC_MAGSAC, 4, mask, 10000, 0.999);
  if (H.empty()) return false;
  // лицо полки не может перевернуться или сжаться в разы
  const double det = H.at<double>(0, 0) * H.at<double>(1, 1) - H.at<double>(0, 1) * H.at<double>(1, 0);
  if (det < 0.3 || det > 3) return false;
  std::vector<int> in;
  for (int i = 0; i < mask.rows; i++)
    if (mask.at<uchar>(i)) in.push_back(i);
  if ((int)in.size() < kMinInliers) return false;
  out.a = ia, out.b = ib;
  const size_t stepBy = std::max<size_t>(1, in.size() / 300);
  for (size_t k = 0; k < in.size(); k += stepBy) {
    const auto p = pa[in[k]], q = pb[in[k]];
    out.pa.emplace_back(p.x - A.w / 2.0, p.y - A.h / 2.0);
    out.pb.emplace_back(q.x - B.w / 2.0, q.y - B.h / 2.0);
  }
  return true;
}

// Длинные прямые: края полок и ценников. По ним видно, под каким углом телефон смотрит на полку.
std::vector<Line> longLines(const std::string& path, const View& v) {
  Mat im = load(path, v.h / 2.0), g;
  std::vector<Line> out;
  if (im.empty()) return out;
  cv::cvtColor(im, g, cv::COLOR_BGR2GRAY);
  std::vector<cv::Vec4f> l;
  cv::createLineSegmentDetector()->detect(g, l);
  const double s = (double)v.h / g.rows;
  for (auto& q : l) {
    Line a{{q[0] * s - v.w / 2.0, q[1] * s - v.h / 2.0}, {q[2] * s - v.w / 2.0, q[3] * s - v.h / 2.0}, 0};
    a.length = cv::norm(a.a - a.b);
    if (a.length > 0.1 * v.w) out.push_back(a);
  }
  return out;
}

double slope(const Line& l, const ToPlane& t) {
  Point2d d = t(l.b) - t(l.a);
  return std::atan2(d.x < 0 ? -d.y : d.y, std::abs(d.x));
}

double soften(double e, double c) { return e / std::sqrt(std::sqrt(1 + (e / c) * (e / c))); }

// Часть ошибки, которая зависит от одного или двух снимков
struct Term {
  int i, j;  // j = -1, если снимок один
  std::function<void(const Pose&, const Pose&, std::vector<double>&)> eval;
};

void solveTerms(std::vector<Pose>& P, const std::vector<Term>& terms) {
  const int n = (int)P.size() * 6;
  auto total = [&](const std::vector<Pose>& Q) {
    double s = 0;
    std::vector<double> r;
    for (auto& t : terms) {
      r.clear();
      t.eval(Q[t.i], Q[std::max(t.j, 0)], r);
      for (double e : r) s += e * e;
    }
    return s;
  };
  double lambda = 1e-3, cost = total(P);
  for (int it = 0; it < 40; it++) {
    Mat A = Mat::zeros(n, n, CV_64F), b = Mat::zeros(n, 1, CV_64F);
    std::vector<double> r, r2;
    for (auto& t : terms) {
      const int m = t.j < 0 ? 6 : 12;
      Pose a = P[t.i], c = P[std::max(t.j, 0)];
      r.clear();
      t.eval(a, c, r);
      std::vector<std::vector<double>> J(m);
      for (int k = 0; k < m; k++) {
        double& x = k < 6 ? a.p[k] : c.p[k - 6];
        const double old = x;
        x += 1e-6;
        r2.clear();
        t.eval(a, c, r2);
        x = old;
        for (size_t e = 0; e < r.size(); e++) J[k].push_back((r2[e] - r[e]) / 1e-6);
      }
      auto at = [&](int k) { return k < 6 ? t.i * 6 + k : t.j * 6 + k - 6; };
      for (int k = 0; k < m; k++) {
        for (int l = 0; l < m; l++) {
          double s = 0;
          for (size_t e = 0; e < r.size(); e++) s += J[k][e] * J[l][e];
          A.at<double>(at(k), at(l)) += s;
        }
        double s = 0;
        for (size_t e = 0; e < r.size(); e++) s += J[k][e] * r[e];
        b.at<double>(at(k)) -= s;
      }
    }
    for (int k = 3; k < 6; k++) A.at<double>(k, k) += 1e12;  // место первого снимка задаёт начало отсчёта
    bool better = false;
    double gain = 0;
    for (int t = 0; t < 8 && !better; t++) {
      Mat D = A.clone(), dx;
      for (int k = 0; k < n; k++) D.at<double>(k, k) = D.at<double>(k, k) * (1 + lambda) + 1e-9;
      if (!cv::solve(D, b, dx, cv::DECOMP_CHOLESKY)) {
        lambda *= 10;
        continue;
      }
      std::vector<Pose> Q = P;
      for (int k = 0; k < n; k++) Q[k / 6].p[k % 6] += dx.at<double>(k);
      const double c2 = total(Q);
      if (c2 < cost) {
        gain = (cost - c2) / cost;
        P = Q, cost = c2, lambda *= 0.3, better = true;
      } else {
        lambda *= 5;
      }
    }
    if (!better || gain < 1e-6) break;
  }
}

double median(std::vector<double> x) {
  if (x.empty()) return 0;
  std::nth_element(x.begin(), x.begin() + x.size() / 2, x.end());
  return x[x.size() / 2];
}

constexpr double kDeg = CV_PI / 180;

// Находит, где стояла камера у каждого снимка. Возвращает медиану расхождения в точках снимка.
double solvePoses(const std::vector<Photo>& input, const std::vector<View>& v, const std::vector<FlatPair>& pairs, double f, std::vector<Pose>& P) {
  const int n = (int)v.size();
  P.assign(n, Pose());
  std::vector<bool> level(n);
  for (int i = 0; i < n; i++) {
    Vec3d d(input[i].down[0], input[i].down[1], input[i].down[2]);
    level[i] = cv::norm(d) > 0.1;
    if (!level[i]) continue;
    d = cv::normalize(d);
    P[i].p[1] = std::asin(std::min(std::max(-d[2], -1.), 1.));
    P[i].p[2] = std::atan2(d[0], d[1]);
  }
  std::vector<double> turn(n, 0);
  std::vector<bool> known(n, false);  // известен ли поворот от прошлого снимка
  for (int i = 1; i < n; i++) {
    known[i] = std::isfinite(input[i].turn) && std::isfinite(input[i - 1].turn);
    turn[i] = turn[i - 1] + (known[i] ? input[i].turn - input[i - 1].turn : 0);
  }
  std::vector<std::vector<Line>> lines(n);
  cv::parallel_for_({0, n}, [&](const cv::Range& r) {
    for (int i = r.start; i < r.end; i++) lines[i] = longLines(input[i].path, v[i]);
  });
  // Общий поворот к полке: при верном угле её края становятся горизонтальными
  double best = -1, yaw0 = 0;
  for (double y = -40 * kDeg; y <= 40 * kDeg; y += 0.5 * kDeg) {
    double s = 0;
    for (int i = 0; i < n; i++) {
      Pose q = P[i];
      q.p[0] = y + turn[i];
      const ToPlane t(q, f);
      for (auto& l : lines[i]) {
        const double e = slope(l, t) / (0.6 * kDeg);
        if (std::abs(e) < 4) s += l.length * std::exp(-e * e);
      }
    }
    s *= std::exp(-(y / (25 * kDeg)) * (y / (25 * kDeg)));
    if (s > best) best = s, yaw0 = y;
  }
  if (best <= 0) yaw0 = 0;
  for (int i = 0; i < n; i++) P[i].p[0] = yaw0 + turn[i];
  for (auto& q : pairs) {  // начальные места по цепочке
    const ToPlane ta(P[q.a], f);
    std::vector<Point2d> xa;
    for (auto& p : q.pa) xa.push_back(ta(p));
    double low = 1e9;
    Pose found = P[q.b];
    for (double k = 0.7; k <= 1.4; k += 0.025) {
      Pose c = P[q.b];
      c.p[3] = c.p[4] = 0, c.p[5] = P[q.a].p[5] * k;
      const ToPlane tb(c, f);
      std::vector<double> dx, dy, e;
      for (size_t i = 0; i < q.pb.size(); i++) {
        const Point2d d = xa[i] - tb(q.pb[i]);
        dx.push_back(d.x), dy.push_back(d.y);
      }
      c.p[3] = median(dx), c.p[4] = median(dy);
      for (size_t i = 0; i < dx.size(); i++) e.push_back(std::hypot(dx[i] - c.p[3], dy[i] - c.p[4]));
      const double m = median(e) / k;
      if (m < low) low = m, found = c;
    }
    P[q.b] = found;
  }
  std::vector<Term> terms;
  for (auto& q : pairs) {
    const double s = 12 / std::sqrt((double)q.pa.size());
    terms.push_back({q.a, q.b, [&q, s, f](const Pose& a, const Pose& b, std::vector<double>& r) {
                       const ToPlane ta(a, f), tb(b, f);
                       for (size_t i = 0; i < q.pa.size(); i++) {
                         const Point2d d = (ta(q.pa[i]) - tb(q.pb[i])) * f;
                         const double e = std::hypot(d.x, d.y), k = s / std::sqrt(std::sqrt(1 + e * e / 4));
                         r.push_back(d.x * k), r.push_back(d.y * k);
                       }
                     }});
  }
  for (int i = 0; i < n; i++) {
    std::vector<Line> keep;
    const ToPlane t(P[i], f);
    for (auto& l : lines[i])
      if (std::abs(slope(l, t)) < 1.5 * kDeg) keep.push_back(l);
    const Pose start = P[i];
    const double tilt = (level[i] ? 0.5 : 4) * kDeg;
    terms.push_back({i, -1, [keep, start, tilt, f](const Pose& a, const Pose&, std::vector<double>& r) {
                       const ToPlane t(a, f);
                       for (auto& l : keep) r.push_back(soften(slope(l, t) / (0.15 * kDeg), 2) * 6 / std::sqrt((double)keep.size()));
                       r.push_back((a.p[1] - start.p[1]) / tilt), r.push_back((a.p[2] - start.p[2]) / tilt);
                       r.push_back(a.p[0] / (12 * kDeg));  // телефон держат примерно прямо на полку
                     }});
    if (i > 0) {
      const double dt = turn[i] - turn[i - 1], w = (known[i] ? 0.4 : 5) * kDeg;
      terms.push_back({i - 1, i, [dt, w](const Pose& a, const Pose& b, std::vector<double>& r) {
                         r.push_back((b.p[0] - a.p[0] - dt) / w);
                         r.push_back(std::log(std::max(b.p[5], 0.05) / std::max(a.p[5], 0.05)) / 0.3);  // расстояние меняется плавно
                       }});
    }
  }
  solveTerms(P, terms);
  std::vector<double> e;
  for (auto& q : pairs) {
    const ToPlane ta(P[q.a], f), tb(P[q.b], f);
    for (size_t i = 0; i < q.pa.size(); i++) e.push_back(cv::norm(ta(q.pa[i]) - tb(q.pb[i])) * f);
  }
  return median(e);
}

// Насколько два соседних снимка похожи там, где оба видят полку: 1 одинаковы, 0 ничего общего.
// Ловит склейку «не тем местом», когда совпала часть одинаковых товаров.
double agreement(const Mat& a, const Mat& b, const Pose& pa, const Pose& pb, double fa) {
  constexpr int N = 160;
  auto view = [&](const Mat& im, const Pose& p, double x0, double x1, double y0, double y1, Mat& mask) {
    const Matx33d Rt = p.toWorld().t();
    Mat mx(N, N, CV_32F), my(N, N, CV_32F), out;
    for (int y = 0; y < N; y++)
      for (int x = 0; x < N; x++) {
        const Vec3d c = Rt * Vec3d(x0 + (x1 - x0) * x / (N - 1) - p.p[3], y0 + (y1 - y0) * y / (N - 1) - p.p[4], p.p[5]);
        mx.at<float>(y, x) = (float)(fa * c[0] / c[2] + im.cols / 2.0);
        my.at<float>(y, x) = (float)(fa * c[1] / c[2] + im.rows / 2.0);
      }
    cv::remap(im, out, mx, my, cv::INTER_LINEAR, cv::BORDER_CONSTANT, 0);
    mask = (mx >= 0) & (mx < im.cols - 1) & (my >= 0) & (my < im.rows - 1);
    return out;
  };
  const double x0 = std::min(pa.p[3], pb.p[3]), x1 = std::max(pa.p[3], pb.p[3]), d = (pa.p[5] + pb.p[5]) / 2;
  const double y = (pa.p[4] + pb.p[4]) / 2, half = 0.45 * a.rows / fa * d;
  Mat ma, mb;
  const Mat A = view(a, pa, x0 - 0.05, x1 + 0.05, y - half, y + half, ma), B = view(b, pb, x0 - 0.05, x1 + 0.05, y - half, y + half, mb);
  const Mat m = ma & mb;
  if (cv::countNonZero(m) < N * N / 10) return 0;
  cv::Scalar ea, sa, eb, sb;
  cv::meanStdDev(A, ea, sa, m);
  cv::meanStdDev(B, eb, sb, m);
  double ab = 0, k = 0;
  for (int i = 0; i < N * N; i++)
    if (m.data[i]) ab += (A.data[i] - ea[0]) * (B.data[i] - eb[0]), k++;
  return ab / k / std::max(sa[0] * sb[0], 1e-6);
}

Result stitchWalk(const std::vector<Photo>& input, double focal35, const std::string& outPath) {
  const int n = (int)input.size();
  std::vector<View> v(n);
  int bad = -1;
  if (!detect(input, v, bad)) return fail("read_failed", bad);
  const double f = focalPixels(focal35, v[0]);
  std::vector<FlatPair> pairs;
  for (int i = 0; i + 1 < n; i++) {
    FlatPair p;
    if (!matchFlat(v, i, i + 1, input[i + 1].shift, p) && !matchFlat(v, i, i + 1, NAN, p)) return fail("align_failed", i + 1);
    pairs.push_back(p);
  }
  for (auto& a : v) a.points.clear(), a.descriptors.release();
  std::vector<Pose> P;
  Result result;
  result.error = solvePoses(input, v, pairs, f, P);
  if (!(result.error < 14)) return fail("align_failed");
  for (int i = 0; i < n; i++)
    if (!(P[i].p[5] > 0.3 && P[i].p[5] < 3 && std::abs(P[i].p[0]) < 45 * kDeg)) return fail("align_failed", i);

  Mat before;
  for (int i = 0; i < n; i++) {
    Mat im = load(input[i].path, 400), now;
    if (im.empty()) return fail("read_failed", i);
    cv::cvtColor(im, now, cv::COLOR_BGR2GRAY);
    cv::blur(now, now, {7, 7});
    if (i > 0) {
      const double same = agreement(before, now, P[i - 1], P[i], f * now.rows / v[i].h);
      result.agreement = std::min(result.agreement, same);
      if (same < kMinAgreement) {
        Result bad = fail("align_failed", i);
        bad.agreement = same;
        return bad;
      }
    }
    before = now;
  }

  std::vector<int> order(n);
  for (int i = 0; i < n; i++) order[i] = i;
  std::sort(order.begin(), order.end(), [&](int a, int b) { return P[a].p[3] < P[b].p[3]; });
  // Каждый снимок нужен только до мест соседних камер: дальше полка видна сбоку
  std::vector<cv::Rect2d> area(n);
  cv::Rect2d all;
  for (int k = 0; k < n; k++) {
    const View& a = v[order[k]];
    const ToPlane t(P[order[k]], f);
    double x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (int c = 0; c < 4; c++) {
      const Point2d q = t({(c & 1 ? 0.5 : -0.5) * a.w, (c & 2 ? 0.5 : -0.5) * a.h});
      x0 = std::min(x0, q.x), x1 = std::max(x1, q.x), y0 = std::min(y0, q.y), y1 = std::max(y1, q.y);
    }
    if (k > 0) x0 = std::max(x0, P[order[k - 1]].p[3] - 0.03);
    if (k + 1 < n) x1 = std::min(x1, P[order[k + 1]].p[3] + 0.03);
    if (x1 - x0 < 0.02) return fail("align_failed", order[k]);
    area[k] = {x0, y0, x1 - x0, y1 - y0};
    all = k ? all | area[k] : area[k];
  }
  const double scale = limitScale(f * kOutputHeight / v[0].h, all.width, all.height);
  std::vector<Warped> w;
  std::vector<double> centers;
  cv::Rect canvas;
  for (int k = 0; k < n; k++) {
    const int i = order[k];
    const Pose& a = P[i];
    Mat im = load(input[i].path, v[i].h * std::min(1.4, scale * a.p[5] / f));
    if (im.empty()) return fail("read_failed", i);
    const Matx33d Rt = a.toWorld().t();
    w.push_back(project(im, f * im.rows / v[i].h, pixelRect(area[k], scale), [&](double x, double y) {
      return Rt * Vec3d(x / scale - a.p[3], y / scale - a.p[4], a.p[5]);
    }));
    centers.push_back(a.p[3] * scale);
    canvas = k ? canvas | rectOf(w.back()) : rectOf(w[0]);
  }
  equalize(w);
  const Mat label = chooseSeams(w, canvas, centers, 60 / scale);
  return finish(w, label, canvas, outPath, result);
}

}  // namespace

Result stitch(Mode mode, const std::vector<Photo>& photos, double focal35, const std::string& outPath) {
  if (photos.size() < 2) return fail("need_more");
  return mode == Mode::walk ? stitchWalk(photos, focal35, outPath) : stitchTurn(photos, focal35, outPath);
}

}  // namespace shelf
