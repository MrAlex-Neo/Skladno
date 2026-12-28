#pragma once
#include <array>
#include <limits>
#include <string>
#include <vector>

namespace shelf {

struct Photo {
  std::string path;
  // Направление вниз в осях снимка (x вправо, y вниз, z вперёд). Нули, если датчиков не было.
  std::array<double, 3> down{0, 0, 0};
  // Поворот вправо от начала съёмки, радианы. NaN, если неизвестен.
  double turn = std::numeric_limits<double>::quiet_NaN();
  // Насколько камера ушла вправо от прошлого снимка, в долях ширины кадра. NaN, если неизвестно.
  double shift = std::numeric_limits<double>::quiet_NaN();
};

struct Result {
  // ok | need_more | read_failed | align_failed | write_failed
  std::string status = "ok";
  int photo = -1;  // какой снимок не подошёл
  int width = 0;
  int height = 0;
  double agreement = 1;  // проход вдоль полки: похожесть худшей пары соседних снимков
  double error = 0;  // расхождение на стыках в точках снимка высотой 1600
};

enum class Mode {
  turn,  // стоим на месте и поворачиваемся
  walk,  // идём вдоль плоской полки или стены
};

// Собирает снимки в одно фото. Снимки идут по порядку съёмки, соседние должны перекрываться.
Result stitch(Mode mode, const std::vector<Photo>& photos, double focal35, const std::string& outPath);

}  // namespace shelf
