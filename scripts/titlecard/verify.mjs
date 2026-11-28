// 对单脚本：先量监看，再量校样，最后复核旧账与双次适配废数。
// 任一格对不上就整张退回（非零退出），不会只改其中一格。
import Color from "../../src/index.js";
import {
	measureMonitor,
	measureProof,
	measureDoubleAdapted,
	measureOldDebts,
	EXPECTED,
} from "./measure.js";

let failures = 0;
const eq = (actual, expected, label) => {
	const ok = Object.is(actual, expected);
	console.log(
		`  ${ok ? "✓" : "✗"} ${label}: 量到 ${actual}` + (ok ? "" : `，单子要 ${expected}`),
	);
	if (!ok) {
		failures++;
	}
};

console.log("【监看单】机房屏幕（D65），留在机房：");
const monitor = measureMonitor();
eq(monitor.contrast, EXPECTED.monitor.contrast, "左格 对比度");
eq(monitor.deltaE, EXPECTED.monitor.deltaE, "右格 色差");

console.log("\n【校样单】客户白（D50），左右两格同时对上才送客户：");
const proof = measureProof();
eq(proof.contrast, EXPECTED.proof.contrast, "左格 对比度");
eq(proof.deltaE, EXPECTED.proof.deltaE, "右格 色差");

console.log("\n【退回防呆】已站校样白又搬一次，应正好掉进两张废数：");
const rejected = measureDoubleAdapted();
eq(rejected.contrast, EXPECTED.rejected.contrast, "废对比度");
eq(rejected.deltaE, EXPECTED.rejected.deltaE, "废色差");

console.log("\n【旧账复核】黑白字幕、纯纯白黑、红蓝明度差，校样不动：");
const debts = measureOldDebts();
eq(debts.wcagWhiteOnBlack, EXPECTED.oldDebts.wcagWhiteOnBlack, "黑底白字 WCAG21");
eq(debts.apcaBlackOnWhite, EXPECTED.oldDebts.apcaBlackOnWhite, "白底黑字 APCA");
eq(debts.lstarRedBlue, EXPECTED.oldDebts.lstarRedBlue, "红蓝 L* 明度差");
eq(debts.michelsonWhiteBlack, EXPECTED.oldDebts.michelsonWhiteBlack, "纯白/纯黑 Michelson");
eq(debts.deltaEWhiteBlack, EXPECTED.oldDebts.deltaEWhiteBlack, "纯白/纯黑 ΔE76");

console.log("\n【两种做法等价】先换算到 D50 再交给现在的读数，应与两路各自记白完全相同：");
{
	const red = new Color("srgb", [1, 0, 0]);
	const blue = new Color("srgb", [0, 0, 1]);
	const r50 = red.to("xyz-d50");
	const b50 = blue.to("xyz-d50");
	const michelson = (c1, c2) => {
		let Y1 = Math.max(c1.coords[1], 0);
		let Y2 = Math.max(c2.coords[1], 0);
		if (Y2 > Y1) {
			[Y1, Y2] = [Y2, Y1];
		}
		return (Y1 - Y2) / (Y1 + Y2);
	};
	const adaptedFirst = {
		contrast: michelson(r50, b50),
		deltaE: Color.distance(r50.to("lab-d65"), b50.to("lab-d65"), "lab-d65"),
	};
	eq(adaptedFirst.contrast, proof.contrast, "先换算 对比度");
	eq(adaptedFirst.deltaE, proof.deltaE, "先换算 色差");
}

console.log(
	`\n${failures === 0 ? "全部对上，四格俱在，旧账未变，可以交单。" : `有 ${failures} 格对不上，整张退回重算。`}`,
);
process.exit(failures === 0 ? 0 : 1);
