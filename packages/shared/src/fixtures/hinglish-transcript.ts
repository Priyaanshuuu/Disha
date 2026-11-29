import type { TranscriptFixture } from "../schemas/transcript";

export const hinglishTranscriptFixture: TranscriptFixture = {
  language: "hi",
  text: "मुझे 'Check Status' बटन पर क्लिक करना है",
  tokens: [
    { token: "मुझे", language: "hi", script: "devanagari" },
    { token: "'Check", language: "en", script: "latin" },
    { token: "Status'", language: "en", script: "latin" },
    { token: "बटन", language: "hi", script: "devanagari" },
    { token: "पर", language: "hi", script: "devanagari" },
    { token: "क्लिक", language: "hi", script: "devanagari" },
    { token: "करना", language: "hi", script: "devanagari" },
    { token: "है", language: "hi", script: "devanagari" },
  ],
  expectedLabel: "Check Status",
};
