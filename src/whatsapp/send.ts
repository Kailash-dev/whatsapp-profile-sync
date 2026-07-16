export async function sendWhatsAppText(input: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
}): Promise<void> {
  if (!input.phoneNumberId || !input.accessToken) {
    console.log(`[whatsapp:dry-run] to=${input.to} body=${JSON.stringify(input.body)}`);
    return;
  }

  const url = `https://graph.facebook.com/v21.0/${input.phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: input.to.replace(/\D/g, ""),
      type: "text",
      text: { body: input.body },
    }),
  });

  if (!res.ok) {
    console.error(`WhatsApp send failed: ${res.status} ${await res.text()}`);
  }
}
