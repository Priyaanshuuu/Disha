/**
 * Prints real Sarvam voice pairs from the account catalog.
 * Run with: npm run voice-catalog:bolna
 *
 * The Bolna key is read from BOLNA_API_KEY or .env.local. Nothing here writes
 * the key to disk, logs it, or adds it to generated agent config.
 */

const API_ORIGIN = "https://api.bolna.ai";
const LANGUAGE = "hi";
const MODEL_ID = "bulbul:v4-flash";

type ProviderPayload = {
  providers?: Array<{
    id: string;
    slug: string;
    is_supported: boolean;
    models?: Array<{
      id: string;
      model_id: string;
      is_supported: boolean;
    }>;
  }>;
};

type VoicesPayload = {
  items?: Array<{
    name: string;
    voice_id: string;
    is_native?: boolean;
  }>;
};

const apiKey = process.env.BOLNA_API_KEY;
if (!apiKey) {
  console.error(
    "BOLNA_API_KEY is missing. Put a Bolna key in .env.local or the shell environment.",
  );
  process.exit(1);
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Bolna API ${response.status}: ${body}`);
  }

  return (await response.json()) as T;
}

const providers = await getJson<ProviderPayload>(
  `/api/v1/voice-config/tts?language=${LANGUAGE}`,
);
const sarvam = providers.providers?.find(
  (provider) => provider.slug === "sarvam" && provider.is_supported,
);
const model = sarvam?.models?.find(
  (candidate) =>
    candidate.model_id === MODEL_ID && candidate.is_supported === true,
);

if (!sarvam || !model) {
  throw new Error(`Sarvam ${MODEL_ID} is not available for language ${LANGUAGE}`);
}

const voices = await getJson<VoicesPayload>(
  `/api/v1/voice-config/tts/voices?provider_id=${encodeURIComponent(sarvam.id)}&model_id=${encodeURIComponent(model.id)}&language=${LANGUAGE}&page=1&page_size=100`,
);
const visibleVoices = voices.items?.slice(0, 10) ?? [];

if (visibleVoices.length === 0) {
  throw new Error("The voice catalog returned no voices for this model/language");
}

console.log(`provider_id=${sarvam.id}`);
console.log(`model_id=${model.id}`);
for (const voice of visibleVoices) {
  console.log(`${voice.name}\t${voice.voice_id}`);
}
