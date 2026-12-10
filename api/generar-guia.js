
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Método no permitido"
    });
  }

  const { perfil, recomendaciones } = req.body || {};

  if (!perfil || !Array.isArray(recomendaciones)) {
    return res.status(400).json({
      error: "Faltan datos para generar la guía"
    });
  }

  try {
    const respuesta = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `
        Eres el asistente informativo de WORKPATH.

        Analiza el perfil y las recomendaciones proporcionadas.
        Explica de forma sencilla por qué las opciones pueden
        encajar con el perfil y qué aspectos debería comprobar
        la persona antes de iniciar un trámite.

        Utiliza únicamente la información proporcionada.
        No inventes requisitos, documentos, plazos ni leyes.
        Si falta información, indícalo claramente.
        No asegures que una persona tiene derecho a un visado.

        PERFIL:
        ${JSON.stringify(perfil)}

        RECOMENDACIONES:
        ${JSON.stringify(recomendaciones)}
      `
    });

    return res.status(200).json({
      guia: respuesta.text
    });

  } catch (error) {
    console.error("Error de Gemini:", error.message);

    return res.status(500).json({
      error: "No se ha podido generar la guía"
    });
  }
}
