/**
 * Rows copied from NSE's own responses, read on 2026-12-23 from
 *   /api/corporate-announcements, /api/corporate-share-holdings-master,
 *   /api/corporate-pledgedata
 * Unused keys are left out; every value kept here is as NSE returned it.
 */
const A = "https://nsearchives.nseindia.in/corporate/";
const CALL = "Analysts/Institutional Investor Meet/Con. Call Updates";

export const ANNOUNCEMENTS = {
  hdfcTranscript: { an_dt: "23-Oct-2026 22:50:22", attchmntFile: `${A}HDFCBANK_23102026224657_SEintimationTranscriptofearningscall17oct2026.pdf`, attchmntText: "HDFC Bank Limited has informed the Exchange about Transcript", desc: CALL, seq_id: "106827180", symbol: "HDFCBANK" },
  hdfcRecording: { an_dt: "17-Oct-2026 22:09:24", attchmntFile: `${A}HDFCBANK_17102026220738_SEintimation-RECORDING-17oct2026.pdf`, attchmntText: "HDFC Bank Limited has informed the Exchange about Link of Recording", desc: CALL, seq_id: "106821374", symbol: "HDFCBANK" },
  hdfcPresentation: { an_dt: "17-Oct-2026 15:15:29", attchmntFile: `${A}HDFCBANK_17102026151509_SE_Intimation_earningcall_presentation17oct2026.pdf`, attchmntText: "HDFC Bank Limited has informed the Exchange about Presentation", desc: CALL, seq_id: "106821121", symbol: "HDFCBANK" },
  // Infosys files its transcript under "Updates", not the call category.
  infyTranscript: { an_dt: "28-Oct-2026 17:38:42", attchmntFile: `${A}Infosys_28102026173824_SE_filing_Earnings_call_transcript.pdf`, attchmntText: "Infosys Limited has informed the Exchange regarding 'Earnings Call Transcript'.", desc: "Updates", seq_id: "106832593", symbol: "INFY" },
  infyPrize: { an_dt: "12-Nov-2026 11:19:58", attchmntFile: `${A}Infosys_12112026111940_PR_12112026.pdf`, attchmntText: "Infosys Limited has informed the Exchange regarding 'Six Promising Researchers Win the Infosys Prize 2026 Awarded by the Infosys Science Foundation'.", desc: "Updates", seq_id: "106856189", symbol: "INFY" },
  // Reliance's file name says nothing; only the text identifies it.
  rilTranscript: { an_dt: "01-Nov-2026 23:09:22", attchmntFile: `${A}kavinavora_01112026230907_SE_01112026.pdf`, attchmntText: "Transcript of the discussion on the Unaudited Financial Results (Consolidated and Standalone) of the Company for the quarter and half year ended September 30, 2026, at the analyst meet held on October 30, 2026, is attached and also available on the website of the Company.", desc: CALL, seq_id: "106838897", symbol: "RELIANCE" },
  rilRecording: { an_dt: "31-Oct-2026 17:34:03", attchmntFile: `${A}kavinavora_31102026173331_SE_31102026_AR.pdf`, attchmntText: "Audio recording of the discussion on the Unaudited Financial Results (Consolidated and Standalone) of the Company for the quarter and half year ended September 30, 2026, at the analyst meet held on October 30, 2026, is available on the website of the Company.", desc: CALL, seq_id: "106838338", symbol: "RELIANCE" },
  mmTranscript: { an_dt: "11-Nov-2026 18:59:05", attchmntFile: `${A}AmitDodani_11112026185839_Intimation_Transcript_Q2F27_Earningscall_05112026.pdf`, attchmntText: "Mahindra & Mahindra Limited has informed the Exchange about Transcript of M&M Analyst Meet Q2F27", desc: CALL, seq_id: "106855618", symbol: "M&M" },
  itcSchedule: { an_dt: "04-Nov-2026 12:18:34", attchmntFile: `${A}ITC_04112026121821_SE.pdf`, attchmntText: "ITC Limited has informed the Exchange about Schedule of meet", desc: CALL, seq_id: "106843743", symbol: "ITC" },
} as const;

const X = "https://nsearchives.nseindia.in/corporate/xbrl/";

/** Adani Ports: two filings end in December 2025, one of them off quarter-end. */
export const SHAREHOLDING_ADANIPORTS = [
  { broadcastDate: "10-OCT-2026 15:51:00", date: "30-SEP-2026", employeeTrusts: "0", pr_and_prgrp: "66.03", public_val: "33.97", recordId: "213718", symbol: "ADANIPORTS", xbrl: `${X}SHP_1735409_10102026035052_WEB.xml` },
  { broadcastDate: "10-JUL-2026 20:40:37", date: "30-JUN-2026", employeeTrusts: "0", pr_and_prgrp: "66.03", public_val: "33.97", recordId: "210827", symbol: "ADANIPORTS", xbrl: `${X}SHP_1690812_10072026084030_WEB.xml` },
  { broadcastDate: "10-APR-2026 11:38:40", date: "31-MAR-2026", employeeTrusts: "0", pr_and_prgrp: "68.02", public_val: "31.98", recordId: "207827", symbol: "ADANIPORTS", xbrl: `${X}SHP_1648459_10042026113833_WEB.xml` },
  { broadcastDate: "11-JAN-2026 11:38:05", date: "31-DEC-2025", employeeTrusts: "0", pr_and_prgrp: "68.02", public_val: "31.98", recordId: "205185", symbol: "ADANIPORTS", xbrl: `${X}SHP_1598335_11012026113757_WEB.xml` },
  { broadcastDate: "24-DEC-2025 10:53:15", date: "23-DEC-2025", employeeTrusts: "0", pr_and_prgrp: "68.02", public_val: "31.98", recordId: "204693", symbol: "ADANIPORTS", xbrl: `${X}SHP_1589282_24122025105308_WEB.xml` },
  { broadcastDate: "10-OCT-2025 13:15:36", date: "30-SEP-2025", employeeTrusts: "0", pr_and_prgrp: "65.89", public_val: "34.11", recordId: "201950", symbol: "ADANIPORTS", xbrl: `${X}SHP_1544115_10102025011529_WEB.xml` },
];

export const SHAREHOLDING_JSW_SEP26 = { broadcastDate: "21-OCT-2026 17:58:17", date: "30-SEP-2026", employeeTrusts: "0.15", pr_and_prgrp: "44.3", public_val: "55.56", recordId: "216175", symbol: "JSWSTEEL", xbrl: `${X}SHP_1743210_21102026055808_WEB.xml` };

export const PLEDGE_JSW = { comNameList: ["JSW Steel Limited"], data: [{ broadcastDt: "23-Dec-2026 16:30:50", numSharesPledged: "185199529", percPromoterHolding: "    44.44", percPromoterShares: "    12.21", percSharesPledged: "7.6", shp: "30-Sep-2026", totPromoterHolding: "1086787248", totPromoterShares: "132730505" }] };
export const PLEDGE_ADANIPORTS = { comNameList: ["Adani Ports and Special Economic Zone Limited"], data: [{ broadcastDt: "23-Dec-2026 16:31:02", numSharesPledged: "16036957", percPromoterHolding: "    66.03", percPromoterShares: "     0.00", percSharesPledged: "0.7", shp: "30-Sep-2026", totPromoterHolding: "1521337573", totPromoterShares: "0" }] };
