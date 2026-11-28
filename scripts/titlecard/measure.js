// 片头字幕：红（sRGB 1,0,0）压蓝（sRGB 0,0,1）的两路上数
//
// 两路：
//   对比度路 —— Michelson 明度对比，(Ymax-Ymin)/(Ymax+Ymin)
//   色差路   —— CIE Lab 上的欧氏距离（ΔE76）
//
// 两种白（同一对红蓝，字本身不改）：
//   监看白 = 屏幕白 = D65（sRGB 原生白点）
//   校样白 = D50（Bradford 适配，sRGB → xyz-d50）
//
// 关键口径（与 colorjs.io 实现对齐）：
//   1. 对比度取“当前所在白点那一路 XYZ 的 Y”。库的 getLuminance 恒读 xyz-d65 的 Y，
//      所以校样对比度必须用适配到 D50 后的 Y 直接套 Michelson，不能把 D50 色丢回
//      contrast("Michelson")（那仍读 D65 的 Y，会退回监看数）。
//   2. 色差的 Lab 参考白跟着单子走：
//      监看：库默认 deltaE76（lab 空间，相对 D50 白归一化）作用在未适配的 sRGB 色上。
//      校样：同一对 sRGB 色在 lab-d65 空间（相对 D65 白）里取欧氏距离。
//      这两种写法与“先把这对色适配到 D50、再交给现在的读数”数值完全一致，
//      因为 Bradford 适配后再相对 D50 白做 Lab 归一化，Lab 坐标不变（von Kries 抵消），
//      而 lab-d65 读数恰好等于适配一次后的 Lab 距离。
//
// 双次适配（屏幕白→校样白→再搬一次）是错误操作，会掉进两张废数：
//   对比度 0.6346507302600758、色差 179.82400456970848，整张退回，不得只改一格。

import Color from "../../src/index.js";
import adapt from "../../src/adapt.js";

const RED = ["srgb", [1, 0, 0]];
const BLUE = ["srgb", [0, 0, 1]];

// 把一个 sRGB 色搬到指定白点下的 XYZ（D65 不动，D50 走一次 Bradford）
export function toXYZAtWhite (color, white) {
	const xyz65 = new Color(...color).to("xyz-d65").coords;
	if (white === "D65") {
		return xyz65;
	}
	if (white === "D50") {
		return adapt("D65", "D50", xyz65);
	}
	throw new TypeError(`只支持监看白 D65 与校样白 D50，收到 ${white}`);
}

// Michelson 明度对比，作用在某一路白点下 XYZ 的 Y 分量
export function michelsonOnY (xyz1, xyz2) {
	let Y1 = Math.max(xyz1[1], 0);
	let Y2 = Math.max(xyz2[1], 0);
	if (Y2 > Y1) {
		[Y1, Y2] = [Y2, Y1];
	}
	const denom = Y1 + Y2;
	return denom === 0 ? 0 : (Y1 - Y2) / denom;
}

// 监看单：机房屏幕，D65，现在这两路给出的数
export function measureMonitor (red = RED, blue = BLUE) {
	const c1 = new Color(...red);
	const c2 = new Color(...blue);
	return {
		white: "D65",
		contrast: Color.contrast(c1, c2, "Michelson"), // 库内部读 xyz-d65 的 Y
		deltaE: Color.deltaE(c1, c2, "76"), // 默认 lab（D50）ΔE76
	};
}

// 校样单：客户白 D50，同一对红蓝换过白之后的数
export function measureProof (red = RED, blue = BLUE) {
	// 对比度路：先适配到 D50，用 D50 那一路的 Y 套 Michelson
	const r50 = toXYZAtWhite(red, "D50");
	const b50 = toXYZAtWhite(blue, "D50");
	const contrast = michelsonOnY(r50, b50);

	// 色差路：同一对 sRGB 色在 lab-d65 里取欧氏距离，
	// 等于“适配一次 D65→D50 后再交回当前色差读数”。
	const deltaE = Color.distance(
		new Color(...red).to("lab-d65"),
		new Color(...blue).to("lab-d65"),
		"lab-d65",
	);

	return { white: "D50", contrast, deltaE };
}

// 双次适配的废数（只用于防呆对单，正常流程绝不产出）
export function measureDoubleAdapted (red = RED, blue = BLUE) {
	let r = toXYZAtWhite(red, "D50");
	let b = toXYZAtWhite(blue, "D50");
	// 颜色已经站在校样白上，又按屏幕白→校样白搬了第二次
	r = adapt("D65", "D50", r);
	b = adapt("D65", "D50", b);

	const contrast = michelsonOnY(r, b);
	// 双次适配后的坐标相对 D50 白做 Lab（库默认 lab 空间）
	const deltaE = Color.deltaE(
		new Color("xyz-d50", r).to("lab"),
		new Color("xyz-d50", b).to("lab"),
		"76",
	);
	return { white: "D50-twice", contrast, deltaE };
}

// 片头以外的旧账：黑白字幕与纯纯白黑，校样不动，必须保持原值
export function measureOldDebts () {
	const white = new Color("srgb", [1, 1, 1]);
	const black = new Color("srgb", [0, 0, 0]);
	const red = new Color(...RED);
	const blue = new Color(...BLUE);
	return {
		wcagWhiteOnBlack: Color.contrast(black, white, "WCAG21"), // 黑底白字可读性
		apcaBlackOnWhite: Color.contrast(white, black, "APCA"), // 白底黑字另一路
		lstarRedBlue: Color.contrast(red, blue, "Lstar"), // 红蓝明度差
		michelsonWhiteBlack: Color.contrast(white, black, "Michelson"), // 纯白纯黑对比
		deltaEWhiteBlack: Color.deltaE(white, black, "76"), // 纯白纯黑色差
	};
}

// 对单：四格（监看左右、校样左右）必须同时对上，任一格不符整张退回
export const EXPECTED = {
	monitor: {
		contrast: 0.49308724161083406,
		deltaE: 184.01904862099684,
	},
	proof: {
		contrast: 0.5717624227871761,
		deltaE: 176.3084955965824,
	},
	rejected: {
		contrast: 0.6346507302600758,
		deltaE: 179.82400456970848,
	},
	oldDebts: {
		wcagWhiteOnBlack: 21,
		apcaBlackOnWhite: 106.04067321268862,
		lstarRedBlue: 24.722239425575232,
		michelsonWhiteBlack: 1,
		deltaEWhiteBlack: 100,
	},
};
