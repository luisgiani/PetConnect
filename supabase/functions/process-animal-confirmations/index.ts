import { createClient } from "npm:@supabase/supabase-js@2";

type PushJob = {
  notification_id: string;
  animal_id: string;
  owner_id: string;
  animal_name: string;
  expo_push_token: string;
};

type ExpoTicket = {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
};

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    return Response.json({ error: "Function is not configured." }, { status: 500 });
  }
  if (request.headers.get("Authorization") !== `Bearer ${serviceRoleKey}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: jobs, error } = await supabase.rpc("process_due_animal_confirmations");
  if (error) {
    console.error("Could not process due animal confirmations:", error.message);
    return Response.json({ error: "Could not process due confirmations." }, { status: 500 });
  }

  const groupedJobs = new Map<string, PushJob[]>();
  for (const job of (jobs ?? []) as PushJob[]) {
    const group = groupedJobs.get(job.notification_id) ?? [];
    group.push(job);
    groupedJobs.set(job.notification_id, group);
  }

  const results: { notificationId: string; sent: boolean; error?: string }[] = [];
  for (const [notificationId, notificationJobs] of groupedJobs) {
    try {
      for (let offset = 0; offset < notificationJobs.length; offset += 100) {
        const messages = notificationJobs.slice(offset, offset + 100).map((job) => ({
          to: job.expo_push_token,
          sound: "default",
          title: "Confirme a disponibilidade",
          body: `O anúncio de ${job.animal_name} precisa ser atualizado.`,
          data: { animalId: job.animal_id, screen: "manage-animals" },
          channelId: "animal-availability",
        }));
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Accept-encoding": "gzip, deflate",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(messages),
        });
        if (!response.ok) throw new Error(`Expo Push returned HTTP ${response.status}.`);

        const payload = await response.json() as { data?: ExpoTicket[]; errors?: unknown[] };
        const tickets = payload.data ?? [];
        const ticketErrors = tickets
          .filter((ticket) => ticket.status !== "ok")
          .map((ticket) => `${ticket.details?.error ?? "PushError"}: ${ticket.message ?? "Push was rejected."}`);
        if (payload.errors?.length) ticketErrors.push(JSON.stringify(payload.errors));
        if (tickets.length !== messages.length || ticketErrors.length) {
          throw new Error(ticketErrors.join("; ") || "Expo returned an incomplete response.");
        }
      }

      const { error: recordError } = await supabase.rpc("record_animal_confirmation_push_result", {
        p_notification_id: notificationId,
        p_sent: true,
        p_error: null,
      });
      if (recordError) throw recordError;
      results.push({ notificationId, sent: true });
    } catch (pushError) {
      const message = pushError instanceof Error ? pushError.message : "Unknown push delivery error.";
      console.error(`Push delivery failed for notification ${notificationId}:`, message);
      const { error: recordError } = await supabase.rpc("record_animal_confirmation_push_result", {
        p_notification_id: notificationId,
        p_sent: false,
        p_error: message,
      });
      if (recordError) {
        console.error(`Could not record push failure for notification ${notificationId}:`, recordError.message);
      }
      results.push({ notificationId, sent: false, error: message });
    }
  }

  return Response.json({
    processed: results.length,
    sent: results.filter((result) => result.sent).length,
    failed: results.filter((result) => !result.sent).length,
  });
});
