import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

function createServiceError(status, message) {
  return Object.assign(new Error(message), { status });
}

function mapProviderError(error) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.code);
  const providerStatus = String(error?.status ?? error?.message ?? '').toLowerCase();
  if (status === 429 || /resource_exhausted|quota|rate.?limit/.test(providerStatus)) {
    return createServiceError(429, 'Gemini usage limit reached. Try again later or check your Google AI Studio quota.');
  }
  if ([400, 401, 403].includes(status) || /api key|api_key|unauthorized|permission denied/.test(providerStatus)) {
    return createServiceError(503, 'Gemini configuration is invalid. Check GEMINI_API_KEY and API access in Google AI Studio.');
  }
  if (status === 404 || /model.*(not found|unavailable)|not found.*model/.test(providerStatus)) {
    return createServiceError(503, 'The configured Gemini model is unavailable. Check GEMINI_MODEL.');
  }
  return createServiceError(502, 'Gemini could not be reached. Please try again shortly.');
}

export async function generateGeminiJson({
  apiKey,
  model,
  system,
  prompt,
  createClient = (key) => new GoogleGenAI({ apiKey: key }),
}) {
  if (!apiKey || apiKey === 'YOUR_API_KEY_HERE') {
    throw createServiceError(503, 'Gemini is not configured. Set GEMINI_API_KEY in the backend environment.');
  }

  let response;
  try {
    const client = createClient(apiKey);
    response = await client.models.generateContent({
      model: model || DEFAULT_GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: system,
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    });
  } catch (error) {
    throw mapProviderError(error);
  }

  const text = typeof response?.text === 'string'
    ? response.text
    : response?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
  if (typeof text !== 'string' || !text.trim()) {
    throw createServiceError(502, 'Gemini returned an empty response. Please try again.');
  }

  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw createServiceError(502, 'Gemini returned invalid structured data. Please try again.');
  }
}
