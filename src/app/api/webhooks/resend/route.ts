import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { storeReceivedEmail } from '@/lib/email/inbound';

export async function POST(req: NextRequest) {
	const payload = await req.text();
	const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
	const apiKey = process.env.RESEND_API_KEY;
	if (!webhookSecret || !apiKey) {
		return NextResponse.json(
			{ error: 'Resend webhook is not configured' },
			{ status: 500 },
		);
	}

	const resend = new Resend(apiKey);
	let event: ReturnType<Resend['webhooks']['verify']>;
	try {
		event = resend.webhooks.verify({
			payload,
			headers: {
				id: req.headers.get('svix-id') ?? '',
				timestamp: req.headers.get('svix-timestamp') ?? '',
				signature: req.headers.get('svix-signature') ?? '',
			},
			webhookSecret,
		});
	} catch (error) {
		console.error('Resend webhook verification failed:', error);
		return NextResponse.json(
			{ error: 'Webhook verification failed' },
			{ status: 400 },
		);
	}

	if (event.type !== 'email.received') {
		return NextResponse.json({ received: true }, { status: 200 });
	}

	try {
		await storeReceivedEmail(event.data.email_id, resend);
		return NextResponse.json({ received: true }, { status: 200 });
	} catch (error) {
		console.error('Resend webhook processing failed:', error);
		return NextResponse.json(
			{ error: 'Webhook processing failed' },
			{ status: 500 },
		);
	}
}
