import { eq } from 'sdk/db';
import { db } from 'sdk';
import { appConfig } from '../schema.js';

export async function getGeminiApiKey() {
  const row = await db
    .select()
    .from(appConfig)
    .where(eq(appConfig.key, 'gemini_api_key'))
    .get();
  return row?.value || null;
}

export async function callGeminiJson({ apiKey, parts, systemInstruction }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  };

  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Empty response from Gemini API');
  }
  return JSON.parse(text);
}
