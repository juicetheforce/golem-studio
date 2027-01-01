// The golem's head from the logo, lit differently in each colour set: ground, top, front and side.
const COLOURS = {
  lagoon: ["#0b1a26", "#c4f4ee", "#45c4c6", "#5b62c9"],
  dusk: ["#171029", "#dcc9ff", "#7fb2ff", "#8a55c4"],
  reef: ["#0a1c24", "#c9fff0", "#4fd0b8", "#7b6be0"],
};
const TOP = "M776 827 1015 696 1291 798 1218 838 1041 772 949 823 1040 858 1065 845 1031 832 1075 808 1194 852 1053 931Z";
const FACE = "M694 877 720 863 847 908 887 968 912 977 960 949 1102 1001V1175L1075 1190 948 1143 908 1086V1043L886 1036V1076L842 1106 718 1062 694 1033Z"
  + "M736.7 939.3 764.3 922.7 826.7 943.3 852.3 977.7V1040.7L824 1057.7 761.7 1035 736.7 997.7ZM941.7 1014.3 969.3 997.7 1031.7 1018.3 1057.3 1052.7V1115.7L1029 1132.7 966.7 1110 941.7 1072.7Z";
const EYES = "M777 961 819 976V1019L777 1004ZM983 1036 1025 1051V1094L983 1079Z";
const JAW = "M736 1114 785 1132V1165L826 1180V1149L977 1207V1239L1013 1253V1222L1062 1240V1353L736 1223Z";
const SIDE = "M1129 943 1351 819.3 1351 955.3 1285 992.1 1285 928.1 1203 973.8 1203 973.8 1129 1015ZM1129 1105 1203 1063.8 1203 1063.8 1351 981.3 1351 1192.3 1129 1316 1129 1204 1129 1204 1229 1148.3 1229 1188.3 1279 1160.5 1279 1094.5 1129 1178Z";
const ARM = "M1101 1052.6 1262 962.9 1262 1008.9 1101 1098.6Z";      // of the glasses

const svg = (tag, attrs) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export function mark(look) {
  const [ground, top, front, side] = COLOURS[look];
  const all = svg("svg", { viewBox: "618 619 812 812", role: "img", "aria-label": "Golem Studio" });
  all.append(svg("path", { d: "M600 600h850v850H600z", fill: ground }));
  for (const [d, fill, round] of [[TOP, top, 5], [FACE, front, 0], [JAW, front, 5], [SIDE, side, 0], [ARM, front, 0], [EYES, front, 5]]) {
    all.append(svg("path", { d, fill, stroke: fill, "stroke-width": round, "stroke-linejoin": "round", "fill-rule": "evenodd" }));
  }
  return all;
}
