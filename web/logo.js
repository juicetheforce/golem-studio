// The golem's head from Ryan's logo, lit differently in each colour set: ground, top, front and side.
const COLOURS = {
  lagoon: ["#0b1a26", "#c4f4ee", "#45c4c6", "#5b62c9"],
  dusk: ["#171029", "#dcc9ff", "#7fb2ff", "#8a55c4"],
  reef: ["#0a1c24", "#c9fff0", "#4fd0b8", "#7b6be0"],
};
const TOP = "M776 827 1015 696 1291 798 1218 838 1041 772 949 823 1040 858 1065 845 1031 832 1075 808 1194 852 1053 931Z";
const FACE = "M696 874 717 862 846 910 887 971 910 980 956 950 1080 994 1099 1019V1182L1078 1191 948 1143 908 1084 887 1076 843 1105 714 1058 696 1035Z"
  + "M769 922 822 941 856 986V1039L827 1058 762 1035 736 1000V942ZM975 997 1028 1016 1061 1061V1114L1032 1133 967 1110 941 1074V1018Z";
const EYES = "M777 961 819 976V1019L777 1004ZM983 1036 1025 1051V1094L983 1079Z";
const JAW = "M736 1114 785 1132V1165L826 1180V1149L977 1207V1239L1013 1253V1222L1062 1240V1353L736 1223Z";
const SIDE = "M1145 936 1323 838C1339 829 1351 839 1351 854V1163C1351 1180 1340 1201 1324 1210L1131 1317V1222L1145 1217V1140L1219 1118C1247 1108 1269 1066 1269 1030C1269 998 1249 982 1220 992L1145 1021Z";
const EAR = "M1245 1045C1245 1067 1229 1088 1213 1088C1202 1088 1198 1079 1198 1068C1198 1046 1214 1025 1230 1025C1241 1025 1245 1034 1245 1045Z";

const svg = (tag, attrs) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export function mark(look) {
  const [ground, top, front, side] = COLOURS[look];
  const all = svg("svg", { viewBox: "618 619 812 812", role: "img", "aria-label": "Golem Studio" });
  all.append(svg("path", { d: "M600 600h850v850H600z", fill: ground }));
  for (const [d, fill] of [[TOP, top], [FACE, front], [JAW, front], [SIDE, side], [EYES, front], [EAR, side]]) {
    all.append(svg("path", { d, fill, stroke: fill, "stroke-width": 5, "stroke-linejoin": "round", "fill-rule": "evenodd" }));
  }
  return all;
}
