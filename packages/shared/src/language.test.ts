import { describe, expect, it } from "vitest";
import {
  BULBUL_V3_LANGUAGES,
  BULBUL_V4_FLASH_LANGUAGES,
  LANGUAGE_CAPABILITIES,
  SARVAM_BOLNA_STT_LANGUAGES,
  USER_LISTENING_VERDICT,
  getLanguageCapability,
  getTtsModel,
  isSarvamSttLanguageOnBolna,
  supportsVoice,
} from "./language";

describe("language capability matrix", () => {
  it("records the 12 verified Sarvam-on-Bolna STT codes", () => {
    expect(SARVAM_BOLNA_STT_LANGUAGES).toEqual([
      "en",
      "hi",
      "bn",
      "ta",
      "te",
      "gu",
      "kn",
      "ml",
      "mr",
      "pa",
      "od",
      "as",
    ]);
    expect(isSarvamSttLanguageOnBolna("od")).toBe(true);
    expect(isSarvamSttLanguageOnBolna("ur")).toBe(false);
  });

  it("records the verified Bulbul TTS split", () => {
    expect(BULBUL_V4_FLASH_LANGUAGES).not.toContain("ml");
    expect(BULBUL_V4_FLASH_LANGUAGES).not.toContain("od");
    expect(BULBUL_V3_LANGUAGES).toContain("ml");
    expect(BULBUL_V3_LANGUAGES).toContain("od");
    expect(getTtsModel("ml")).toBe("bulbul:v3");
    expect(getTtsModel("od")).toBe("bulbul:v3");
  });

  it("records the user's Sarvam call listening verdict", () => {
    expect(LANGUAGE_CAPABILITIES.length).toBeGreaterThan(0);
    expect(USER_LISTENING_VERDICT.source).toBe("user listening verdict");
    expect(USER_LISTENING_VERDICT.listenedVia).toBe("Sarvam call agent");
    expect(USER_LISTENING_VERDICT.languages).toEqual([
      "hi",
      "en",
      "hinglish",
    ]);
    expect(USER_LISTENING_VERDICT.outcome).toBe("acceptable for demo");
    expect(getLanguageCapability("hi").verifiedByNativeSpeaker).toBe(true);
    expect(getLanguageCapability("en").verifiedByNativeSpeaker).toBe(true);
    expect(
      getLanguageCapability("hi").codeMixingVerifiedByNativeSpeaker,
    ).toBe(true);
    expect(
      LANGUAGE_CAPABILITIES.filter(
        (language) => language.verifiedByNativeSpeaker,
      )
        .map((language) => language.code)
        .sort(),
    ).toEqual(["en", "hi"]);
  });

  it("keeps Hindi/English in voice mode with endpointing profiles", () => {
    const hindi = getLanguageCapability("hi");
    const english = getLanguageCapability("en");

    expect(supportsVoice("hi")).toBe(true);
    expect(supportsVoice("en")).toBe(true);
    expect(hindi.sttProvider).toBe("soniox");
    expect(english.sttProvider).toBe("soniox");
    expect(hindi.endpointingProfile).toBe("patient");
    expect(english.endpointingProfile).toBe("standard");
    expect(hindi.bakeOffStatus).toBe("deep-tested");
    expect(english.bakeOffStatus).toBe("deep-tested");
  });

  it("marks Bengali as the Step 14 smoke-test language, not native-verified", () => {
    const bengali = getLanguageCapability("bn");

    expect(supportsVoice("bn")).toBe(true);
    expect(bengali.sttProvider).toBe("sarvam");
    expect(bengali.ttsProvider).toBe("bulbul-v4-flash");
    expect(bengali.bakeOffStatus).toBe("smoke-test");
    expect(bengali.verifiedByNativeSpeaker).toBe(false);
  });

  it("degrades unsupported STT/TTS languages to captions-only", () => {
    const assamese = getLanguageCapability("as");
    const urdu = getLanguageCapability("ur");

    expect(assamese.sttProvider).toBe("sarvam");
    expect(getTtsModel("as")).toBeNull();
    expect(assamese.captionsOnly).toBe(true);
    expect(supportsVoice("as")).toBe(false);

    expect(urdu.sttProvider).toBe("none");
    expect(urdu.ttsProvider).toBe("none");
    expect(urdu.captionsOnly).toBe(true);
    expect(supportsVoice("ur")).toBe(false);
  });
});
