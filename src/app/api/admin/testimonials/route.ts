import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/firebase/auth';
import {
  getTestimonialsSettings,
  updateTestimonialsSettings,
} from '@/services/testimonials';

export async function GET() {
  try {
    await requireAdmin();
    const settings = await getTestimonialsSettings();
    return NextResponse.json(settings);
  } catch (err: any) {
    if (err?.message === 'UNAUTHORIZED' || err?.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: err?.message || 'Failed to load testimonials' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    await requireAdmin();
    const body = (await req.json()) as { enabled?: boolean; items?: any[] };
    const updated = await updateTestimonialsSettings({
      enabled: Boolean(body?.enabled),
      items: Array.isArray(body?.items) ? body.items : [],
    });
    return NextResponse.json(updated);
  } catch (err: any) {
    if (err?.message === 'UNAUTHORIZED' || err?.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: err?.message || 'Failed to update testimonials' },
      { status: 500 }
    );
  }
}
