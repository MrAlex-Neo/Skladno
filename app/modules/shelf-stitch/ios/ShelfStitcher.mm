#import "ShelfStitcher.h"
#import <ImageIO/ImageIO.h>

#include <exception>
#include <new>

#include "cpp/shelf_stitch.hpp"

// Фокусное расстояние в пересчёте на 35 мм из самого снимка
static double Focal35(NSString *path) {
  CGImageSourceRef src = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], nil);
  if (!src) return 0;
  NSDictionary *p = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(src, 0, nil));
  CFRelease(src);
  return [p[(NSString *)kCGImagePropertyExifDictionary][(NSString *)kCGImagePropertyExifFocalLenIn35mmFilm] doubleValue];
}

@implementation ShelfStitcher

+ (NSDictionary<NSString *, id> *)stitchPaths:(NSArray<NSString *> *)paths
                                         walk:(BOOL)walk
                                        downs:(NSArray<NSArray<NSNumber *> *> *)downs
                                        turns:(NSArray<NSNumber *> *)turns
                                       shifts:(NSArray<NSNumber *> *)shifts
                                      outPath:(NSString *)outPath {
  CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
  shelf::Result r;
  try {
    std::vector<shelf::Photo> photos;
    for (NSUInteger i = 0; i < paths.count; i++) {
      shelf::Photo p;
      p.path = paths[i].UTF8String;
      if (i < downs.count && downs[i].count == 3)
        for (int k = 0; k < 3; k++) p.down[k] = downs[i][k].doubleValue;
      // 1e9 значит «неизвестно»
      if (i < turns.count && fabs(turns[i].doubleValue) < 1e6) p.turn = turns[i].doubleValue;
      if (i < shifts.count && fabs(shifts[i].doubleValue) < 1e6) p.shift = shifts[i].doubleValue;
      photos.push_back(p);
    }
    r = shelf::stitch(walk ? shelf::Mode::walk : shelf::Mode::turn, photos, paths.count ? Focal35(paths[0]) : 0, outPath.UTF8String);
  } catch (const std::bad_alloc &) {
    r.status = "out_of_memory";
  } catch (const std::exception &e) {
    NSLog(@"ShelfStitch: %s", e.what());
    r.status = "failed";
  }
  return @{
    @"status" : @(r.status.c_str()),
    @"photo" : @(r.photo),
    @"width" : @(r.width),
    @"height" : @(r.height),
    @"error" : @(r.error),
    @"agreement" : @(r.agreement),
    @"ms" : @((CFAbsoluteTimeGetCurrent() - start) * 1000),
  };
}

@end
