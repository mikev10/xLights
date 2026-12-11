# Proof-of-concept Node addon linking the wx-free core (xlights_core).
# Needs -DXL_BUILD_TESTS=ON -DXL_TEST_FULL_CORE=ON (that defines xlights_core)
# plus -DNODE_INC=<node headers include/node> -DNODE_LIB=<node.lib>.
add_library(xlights_node SHARED
    addon.cpp
    ${XL_REPO_ROOT}/tests/unit/support/GLFunctionPointers.cpp)
set_target_properties(xlights_node PROPERTIES PREFIX "" SUFFIX ".node")
target_compile_definitions(xlights_node PRIVATE NAPI_VERSION=8 NODE_GYP_MODULE_NAME=xlights_node)
target_include_directories(xlights_node PRIVATE ${NODE_INC})
target_link_libraries(xlights_node PRIVATE xlights_core ${NODE_LIB})
add_custom_command(TARGET xlights_node POST_BUILD
    COMMAND ${CMAKE_COMMAND}
        "-DSRC_DIR=${XL_REPO_ROOT}/bin64"
        "-DDST_DIR=$<TARGET_FILE_DIR:xlights_node>"
        "-DGLOB_PAT=*.dll"
        -P "${XL_REPO_ROOT}/cmake/safe_copy_dlls.cmake")
if(WIN32)
    target_link_libraries(xlights_node PRIVATE delayimp)
    target_link_options(xlights_node PRIVATE /DELAYLOAD:node.exe)
endif()
