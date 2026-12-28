#include <android/log.h>
#include <jni.h>

#include <cmath>
#include <exception>
#include <new>
#include <sstream>

#include "shelf_stitch.hpp"

static std::string text(JNIEnv *env, jstring s) {
  const char *c = env->GetStringUTFChars(s, nullptr);
  std::string r = c ? c : "";
  if (c) env->ReleaseStringUTFChars(s, c);
  return r;
}

static std::vector<double> numbers(JNIEnv *env, jdoubleArray a) {
  std::vector<double> r(env->GetArrayLength(a));
  env->GetDoubleArrayRegion(a, 0, (jsize)r.size(), r.data());
  return r;
}

// Ответ строкой: статус, номер фото, ширина, высота, расхождение, похожесть
extern "C" JNIEXPORT jstring JNICALL Java_expo_modules_shelfstitch_ShelfStitcher_stitch(
    JNIEnv *env, jobject, jboolean walk, jobjectArray paths, jdoubleArray downs, jdoubleArray turns, jdoubleArray shifts, jdouble focal35, jstring outPath) {
  shelf::Result r;
  try {
    const jsize n = env->GetArrayLength(paths);
    const auto d = numbers(env, downs), t = numbers(env, turns), s = numbers(env, shifts);
    std::vector<shelf::Photo> photos(n);
    for (jsize i = 0; i < n; i++) {
      auto p = (jstring)env->GetObjectArrayElement(paths, i);
      photos[i].path = text(env, p);
      env->DeleteLocalRef(p);
      // 1e9 значит «неизвестно»
      if (i < (jsize)t.size() && std::abs(t[i]) < 1e6) photos[i].turn = t[i];
      if (i < (jsize)s.size() && std::abs(s[i]) < 1e6) photos[i].shift = s[i];
      if (d.size() >= (size_t)(i + 1) * 3)
        for (int k = 0; k < 3; k++) photos[i].down[k] = d[i * 3 + k];
    }
    r = shelf::stitch(walk ? shelf::Mode::walk : shelf::Mode::turn, photos, focal35, text(env, outPath));
  } catch (const std::bad_alloc &) {
    r.status = "out_of_memory";
  } catch (const std::exception &e) {
    __android_log_print(ANDROID_LOG_ERROR, "ShelfStitch", "%s", e.what());
    r.status = "failed";
  }
  std::ostringstream o;
  o << r.status << ' ' << r.photo << ' ' << r.width << ' ' << r.height << ' ' << r.error << ' ' << r.agreement;
  return env->NewStringUTF(o.str().c_str());
}
