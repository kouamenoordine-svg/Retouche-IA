
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || "" });

export const editImageWithAI = async (
  base64Image: string,
  prompt: string,
  aspectRatio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9" = "3:4"
): Promise<string | null> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Image.split(',')[1] || base64Image,
              mimeType: 'image/png',
            },
          },
          {
            text: `Réalise une modification hyper-réaliste de cette affiche publicitaire. ${prompt}. Conserve une qualité professionnelle, des ombres réalistes et un style digne de Pinterest.`,
          },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio,
        },
      },
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    return null;
  } catch (error) {
    console.error("AI Editing Error:", error);
    return null;
  }
};

export const generateCreativeSlogans = async (context: string, base64Image?: string): Promise<string[]> => {
  try {
    const parts: any[] = [
      { text: `Agis en tant que copywriter publicitaire senior spécialisé dans le luxe et le design. Analyse l'image fournie (si présente) et le contexte suivant : "${context || "Produit moderne"}". Génère 5 slogans publicitaires percutants, courts et créatifs en français. Les slogans doivent être adaptés à une publication Pinterest haut de gamme. Retourne uniquement la liste des slogans, un par ligne, sans numérotation ni guillemets.` }
    ];

    if (base64Image) {
      parts.push({
        inlineData: {
          data: base64Image.split(',')[1] || base64Image,
          mimeType: 'image/png',
        },
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: { parts },
    });
    
    const text = response.text || "";
    return text
      .split('\n')
      .map(s => s.trim())
      .filter(s => s.length > 0)
      .map(s => s.replace(/^\d+[\.\)]\s*/, '').replace(/^["']|["']$/g, '').trim())
      .slice(0, 5);
  } catch (error) {
    console.error("Slogan Generation Error:", error);
    return ["L'élégance redéfinie", "L'innovation à votre portée", "L'excellence au quotidien"];
  }
};

// Maintenu pour la compatibilité si nécessaire ailleurs
export const generateSlogan = async (context: string): Promise<string> => {
  const slogans = await generateCreativeSlogans(context);
  return slogans[0];
};
