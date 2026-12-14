import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

const ALLOWED_LANGUAGES = new Set(["fr", "hi", "nl"]);

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Please sign in to translate stories." }, { status: 401 });

  const key = process.env.AZURE_TRANSLATOR_KEY;
  if (!key) return NextResponse.json({ error: "Story translation is not configured yet." }, { status: 503 });

  const body = await request.json().catch(() => null) as { language?: string; texts?: string[] } | null;
  if (!body || !body.language || !ALLOWED_LANGUAGES.has(body.language) || !Array.isArray(body.texts)) {
    return NextResponse.json({ error: "Choose French, Hindi, or Dutch and provide story text." }, { status: 400 });
  }
  if (body.texts.length < 1 || body.texts.length > 100 || body.texts.some((text) => typeof text !== "string" || text.length > 12000)) {
    return NextResponse.json({ error: "The story text is too large to translate in one request." }, { status: 400 });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Ocp-Apim-Subscription-Key": key,
  };
  if (process.env.AZURE_TRANSLATOR_REGION) headers["Ocp-Apim-Subscription-Region"] = process.env.AZURE_TRANSLATOR_REGION;

  try {
    const response = await fetch("https://api.cognitive.microsofttranslator.com/translate?api-version=2026-06-06", {
      method: "POST",
      headers,
      body: JSON.stringify({
        inputs: body.texts.map((text) => ({ text, language: "en", targets: [{ language: body.language }] })),
      }),
    });
    if (!response.ok) return NextResponse.json({ error: "Translation service could not translate this story." }, { status: 502 });
    const result = await response.json() as { value?: { translations?: { language: string; text: string }[] }[] };
    const translations = result.value?.map((item) => item.translations?.[0]?.text ?? "") ?? [];
    if (translations.length !== body.texts.length || translations.some((text) => !text)) {
      return NextResponse.json({ error: "Translation returned an incomplete story." }, { status: 502 });
    }
    return NextResponse.json({ translations });
  } catch {
    return NextResponse.json({ error: "Could not reach the translation service." }, { status: 502 });
  }
}
