cmake_minimum_required(VERSION 3.22)
project(shelfstitch CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(OpenCV REQUIRED CONFIG)

# Сама склейка одна на обе платформы и лежит рядом с iOS-частью
set(SHARED ${CMAKE_CURRENT_SOURCE_DIR}/../../../../ios/cpp)
add_library(shelfstitch SHARED jni.cpp ${SHARED}/shelf_stitch.cpp)
target_include_directories(shelfstitch PRIVATE ${SHARED})
target_compile_options(shelfstitch PRIVATE -O3 -fexceptions -frtti)
target_link_libraries(shelfstitch OpenCV::opencv_java4 log)
