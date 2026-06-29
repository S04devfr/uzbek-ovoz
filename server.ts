import express from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// API routes go here FIRST
app.post("/api/tts", async (req: any, res: any) => {
  try {
    const { text, voiceName, style, speed } = req.body;
    if (!text) {
      return res.status(400).json({ error: "Matn kiritilmadi" });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ 
        error: "GEMINI_API_KEY topilmadi. Iltimos, Sozlamalar orqali API kalitni kiriting." 
      });
    }

    // Voice mapping:
    // Dilnoza -> Zephyr
    // Madina -> Kore
    // Sardor -> Puck
    // Jasur -> Charon
    // Farrux -> Fenrir
    const voiceMapping: Record<string, string> = {
      "Dilnoza": "Zephyr",
      "Madina": "Kore",
      "Sardor": "Puck",
      "Jasur": "Charon",
      "Farrux": "Fenrir"
    };

    const resolvedSystemVoice = voiceMapping[voiceName] || "Zephyr";

    // Style emotional prefix
    let stylePrefix = "";
    if (style === "cheerful") {
      stylePrefix = "Say cheerfully: ";
    } else if (style === "calm") {
      stylePrefix = "Say calmly and softly: ";
    } else if (style === "serious") {
      stylePrefix = "Say seriously and formally: ";
    } else if (style === "dramatic") {
      stylePrefix = "Say with drama and high excitement: ";
    } else if (style === "natural") {
      stylePrefix = "Say naturally: ";
    }

    const userConfiguredPromptWithEmotion = `${stylePrefix}${text}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: userConfiguredPromptWithEmotion }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: resolvedSystemVoice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      return res.status(500).json({ error: "Ovoz hosil qilib bo'lmadi. Gemini API audio qaytarmadi." });
    }

    res.json({
      audio: base64Audio,
      voiceName,
      style,
      speed,
      timestamp: Date.now()
    });
  } catch (error: any) {
    console.error("TTS Error:", error);
    res.status(500).json({ error: error.message || "TTS xatoligi yuz berdi" });
  }
});

app.post("/api/enhance-text", async (req: any, res: any) => {
  try {
    const { text } = req.body;
    if (!text) {
      return res.status(400).json({ error: "Matn kiritilmadi" });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ 
        error: "GEMINI_API_KEY topilmadi. Iltimos, Sozlamalar orqali API kalitni kiriting." 
      });
    }

    // Call standard "gemini-3.5-flash" with explicit structural prompts
    const prompt = `Siz o'zbek tili mutaxassisiz. Quyidagi o'zbekcha matnni o'qing va uning imlosini, tahririni yaxshilang.
Matndagi o' va g' harflarini to'g'ri o‘ va g‘ (oq quloqli apostrof: Unicode U+02BB modifier letter turned comma) ko'rinishiga keltiring.
Tinish belgilarini va grammatik qo'shimchalarni to'g'rilang, ammo matnning umumiy ma'nosini va so'zlarini o'zgartirmang.
Ovoz sintezi uchun matn chiroyli, ravon va to'g'ri o'qiladigan holatga kelsin.

MUHIM QOIDA: Faqat to'g'rilangan matnning o'zini qaytaring. Hech qanday qo'shimcha izoh, tushuntirish yoki salomlashish yozmang. Chat ko'rinishida javob bermang, shunchaki toza tahrirlangan matnni qaytaring!

Matn:
"${text}"`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    const enhancedText = response.text || text;

    res.json({ text: enhancedText.trim() });
  } catch (error: any) {
    console.error("Text Enhancer Error:", error);
    res.status(500).json({ error: error.message || "Matnni tahrirlashda xatolik yuz berdi" });
  }
});

// Vite middleware configuration for serving frontend
async function configureFrontend() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
}

configureFrontend().then(() => {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
});
