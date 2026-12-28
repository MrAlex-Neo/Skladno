package expo.modules.shelfstitch

object ShelfStitcher {
  init {
    System.loadLibrary("shelfstitch")
  }

  external fun stitch(walk: Boolean, paths: Array<String>, downs: DoubleArray, turns: DoubleArray, shifts: DoubleArray, focal35: Double, outPath: String): String
}
