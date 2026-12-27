#!/bin/bash
# Usage: tools/convert-cars.sh [id ...]   Converts the cars from D:\Assets into public/assets/cars.
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; P="D:/Assets/All Props"
CARS=("rx7|4.28|-y|$P/2002_Mazda_RX-7_Spirit_R_Type_A_FD.usdz" "p964|4.27|-y|$P/1992_Porsche_911_964_Turbo_S_3.usdz" "caliburn|4.9|-y|$P/Rayfield_Caliburn__www.vecarz.usdz"
"r32|4.55|-y|$P/Skyline_R32.fbx" "gt3|4.57|-y|$P/Porsche_911_GT3.usdz" "ironhowl|5.0|+x|$P/IRON_HOWL_V8.usdz"
"m1|4.36|-y|$P/1980_BMW_M1_AHG_Studie.usdz" "st|4.57|-y|$P/2024_Porsche_911_ST.usdz" "p930|4.29|-y|$P/FREE_1975_Porsche_911_930_Turbo.usdz"
"rs72|4.1|-y|$P/1972_Porsche_911_Carrera_RS.usdz" "v600|4.75|-y|$P/Aston_Martin_V8_Vantage_V600.usdz" "m8|5.0|-y|$P/BMW_M8_GTE__www.vecarz.usdz"
"rb16b|5.5|-y|$P/F1_2021_Red_Bull_RB16b.usdz" "truck|12.5|-y|$P/Truck.usdz" "van|6.3|+x|$P/90_Light_Commercial_Truck_-_Low_poly_model.usdz")
Q0=(); Q1=(); Q2=(); i=0
for c in "${CARS[@]}"; do [[ $# -gt 0 && ! " $* " == *" ${c%%|*} "* ]] && continue
  case $((i++ % 3)) in 0) Q0+=("$c");; 1) Q1+=("$c");; 2) Q2+=("$c");; esac; done
run(){ [ $# -gt 0 ] && "$B" -b --factory-startup --disable-autoexec --python tools/convert_car.py -- public/assets/cars "$@" 2>&1 | grep -E '^@@'; }
run "${Q0[@]}" & run "${Q1[@]}" & run "${Q2[@]}" & wait
