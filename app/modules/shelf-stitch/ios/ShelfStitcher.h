#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface ShelfStitcher : NSObject
+ (NSDictionary<NSString *, id> *)stitchPaths:(NSArray<NSString *> *)paths
                                         walk:(BOOL)walk
                                        downs:(NSArray<NSArray<NSNumber *> *> *)downs
                                        turns:(NSArray<NSNumber *> *)turns
                                       shifts:(NSArray<NSNumber *> *)shifts
                                      outPath:(NSString *)outPath;
@end

NS_ASSUME_NONNULL_END
