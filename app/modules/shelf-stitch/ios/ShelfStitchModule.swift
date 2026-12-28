import ExpoModulesCore

public class ShelfStitchModule: Module {
  // Отдельная очередь: склейка занимает секунды и не должна держать остальные вызовы
  private let queue = DispatchQueue(label: "shelf.stitch", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("ShelfStitch")

    AsyncFunction("stitch") { (mode: String, paths: [String], downs: [[Double]], turns: [Double], shifts: [Double], outPath: String) -> [String: Any] in
      autoreleasepool {
        ShelfStitcher.stitchPaths(
          paths,
          walk: mode == "walk",
          downs: downs.map { $0.map { NSNumber(value: $0) } },
          turns: turns.map { NSNumber(value: $0) },
          shifts: shifts.map { NSNumber(value: $0) },
          outPath: outPath
        )
      }
    }.runOnQueue(queue)
  }
}
