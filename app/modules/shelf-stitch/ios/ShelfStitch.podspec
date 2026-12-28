Pod::Spec.new do |s|
  s.name           = 'ShelfStitch'
  s.version        = '0.1.0'
  s.summary        = 'Склейка фото полки в одно'
  s.author         = 'shelf-scan'
  s.homepage       = 'https://example.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.{h,mm,swift}', 'cpp/*.{hpp,cpp}'
  s.public_header_files = 'ShelfStitcher.h'
  s.vendored_frameworks = 'vendor/opencv2.framework'
  s.frameworks = 'Accelerate', 'AVFoundation', 'CoreGraphics', 'CoreImage', 'CoreMedia', 'CoreVideo', 'QuartzCore', 'UIKit', 'ImageIO'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'GCC_OPTIMIZATION_LEVEL' => '3'
  }
end
