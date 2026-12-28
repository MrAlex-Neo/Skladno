package expo.modules.shelfstitch

import android.media.ExifInterface
import android.os.SystemClock
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import expo.modules.kotlin.Promise

class ShelfStitchModule : Module() {
  // Одна склейка за раз: каждой нужно много памяти. Остальные вызовы приложения она не держит.
  private val scope = CoroutineScope(Dispatchers.Default.limitedParallelism(1))

  override fun definition() = ModuleDefinition {
    Name("ShelfStitch")

    AsyncFunction("stitch") { mode: String, paths: List<String>, downs: List<List<Double>>, turns: List<Double>, shifts: List<Double>, outPath: String, promise: Promise ->
      scope.launch {
        try {
          promise.resolve(stitch(mode, paths, downs, turns, shifts, outPath))
        } catch (e: Throwable) {
          Log.e("ShelfStitch", "Склейка не удалась", e)
          promise.reject("ERR_SHELF_STITCH", e.message, e)
        }
      }
    }
  }

  private fun stitch(mode: String, paths: List<String>, downs: List<List<Double>>, turns: List<Double>, shifts: List<Double>, outPath: String): Map<String, Any> {
    val start = SystemClock.elapsedRealtime()
    val flat = DoubleArray(paths.size * 3) { downs.getOrNull(it / 3)?.getOrNull(it % 3) ?: 0.0 }
    val r = ShelfStitcher.stitch(mode == "walk", paths.toTypedArray(), flat, turns.toDoubleArray(), shifts.toDoubleArray(), focal35(paths), outPath).split(' ')
    val ms = SystemClock.elapsedRealtime() - start
    Log.i("ShelfStitch", "$r, $ms мс")
    return mapOf(
      "status" to r[0],
      "photo" to r[1].toInt(),
      "width" to r[2].toInt(),
      "height" to r[3].toInt(),
      "error" to r[4].toDouble(),
      "agreement" to r[5].toDouble(),
      "ms" to ms.toDouble()
    )
  }

  /** Фокусное расстояние в пересчёте на 35 мм из самого снимка. */
  private fun focal35(paths: List<String>): Double = try {
    paths.firstOrNull()?.let { ExifInterface(it).getAttributeInt(ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM, 0).toDouble() } ?: 0.0
  } catch (e: Exception) {
    0.0
  }
}
