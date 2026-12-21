// Supabase Edge Function: resumen-dia
// Genera con Claude el resumen del día para la coordinadora (Laura).
// Lee los trabajos del día con la clave de servicio (el navegador no envía el texto del prompt),
// llama a la API de Anthropic y guarda el resultado en la tabla «resumenes».
// Secreto necesario: ANTHROPIC_API_KEY (Supabase > Edge Functions > Secrets).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODELO = "claude-haiku-5-5";

const TAREAS: Record<string, string> = {
  antifouling: "Antifouling", lijado: "Lijado de casco", pulido: "Pulido de casco",
  limpieza: "Limpieza de cubierta", anodos: "Cambio de ánodos", propspeed: "Propspeed en hélices",
};
const hm = (m: number | null | undefined) =>
  m == null ? "--:--" : String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { dia } = await req.json();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? "")) return json({ error: "Fecha no válida" }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: T, error } = await db.from("trabajos").select("*").or(`dia.eq.${dia},estado.eq.corregir,estado.eq.en curso`);
    if (error) throw error;

    // Hechos del día en texto compacto (sin datos personales reales: son ficticios)
    const lineas = (T ?? []).map((t) => {
      const p = t.parte;
      const mats = p?.mats?.length
        ? p.mats.map((m: any) => `${m.n} ${m.q} ${m.u}${m.otro ? " [fuera de catálogo]" : ""}`).join("; ")
        : p ? "sin material" : "-";
      return [
        `${t.barco} · ${TAREAS[t.tarea] ?? t.tarea} · ${t.operario} · día ${t.dia} ${t.hora}`,
        `estado=${t.estado}${t.validacion ? " validación=" + t.validacion : ""}`,
        p ? `horas ${hm(p.ini)}-${hm(p.fin)} (${Math.round((p.fin - p.ini) / 6) / 10} h)` : t.inicio_real != null ? `empezado a las ${hm(t.inicio_real)}, sin terminar` : "",
        p ? `material: ${mats}` : "",
        p?.aviso ? `aviso automático: ${p.aviso.txt}${p.aviso.confirmado ? " (el operario lo envió igual)" : ""}` : "",
        t.devolucion ? `devuelto: ${t.devolucion.motivo}${t.devolucion.txt ? " – " + t.devolucion.txt : ""}` : "",
      ].filter(Boolean).join(" | ");
    });

    const prompt = `OBJETIVO
Resume el día del varadero para Laura, la coordinadora de explanada, para que en menos de un minuto sepa qué revisar primero antes de validar los partes.

CONTEXTO
Varadero de un puerto deportivo. Los operarios registran en el móvil cada trabajo: horas y material. Las comprobaciones exactas (falta la pintura en un antifouling, cantidad imposible, solapes, horas de fin) ya las hace una regla fija y aparecen como «aviso automático». Tu valor está en lo que una regla no ve: interpretar las notas de devolución, el material fuera de catálogo, trabajos empezados que nadie ha cerrado, operarios con muy pocas horas registradas o reparto desigual, y patrones repetidos.
Fecha: ${dia}. Jornada de referencia: 8 h por operario.
Trabajos:
${lineas.join("\n") || "(ninguno)"}

RESTRICCIONES
- Usa solo los datos de arriba. No inventes barcos, cantidades ni causas. Si algo no se puede saber, no lo afirmes.
- No repitas los avisos automáticos tal cual; menciónalos solo si aportas algo (p. ej. que se repiten).
- Español, frases cortas, sin tecnicismos. Nada de saludos ni conclusiones.
- Máximo 4 puntos y máximo 3 elementos de atención.

FORMATO DE SALIDA
Solo JSON válido, sin texto alrededor:
{"puntos":["..."],"atencion":[{"barco":"...","motivo":"..."}]}
«atencion» = lo que Laura debería mirar primero, ordenado por importancia. Puede estar vacío.

CRITERIO DE ÉXITO
Laura puede decidir por dónde empezar sin abrir cada parte, y cada frase se puede comprobar en los datos.`;

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: MODELO, max_tokens: 700, messages: [{ role: "user", content: prompt }] }),
    });
    if (!r.ok) throw new Error("Anthropic " + r.status + ": " + (await r.text()).slice(0, 300));
    const out = await r.json();
    const txt: string = out.content?.map((c: any) => c.text ?? "").join("") ?? "";
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("Respuesta sin JSON");
    const res = JSON.parse(m[0]);
    const texto = {
      puntos: (Array.isArray(res.puntos) ? res.puntos : []).slice(0, 4).map(String),
      atencion: (Array.isArray(res.atencion) ? res.atencion : []).slice(0, 3)
        .map((a: any) => ({ barco: String(a.barco ?? ""), motivo: String(a.motivo ?? "") })),
    };
    const fila = { dia, texto, modelo: out.model ?? MODELO, generado: new Date().toISOString() };
    const { error: e2 } = await db.from("resumenes").upsert(fila);
    if (e2) throw e2;
    return json(fila);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
