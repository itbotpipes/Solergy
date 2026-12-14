import { getAdminFirestore } from '@/lib/firebase/admin';
import TESTIMONIALS, { type Testimonial } from '@/data/testimonials';
import { revalidatePath } from 'next/cache';

export interface TestimonialsSettings {
  enabled: boolean;
  items: Testimonial[];
  updatedAt?: number;
}

const COLLECTION = 'settings';
const DOC_ID = 'testimonials';

export async function getTestimonialsSettings(): Promise<TestimonialsSettings> {
  try {
    const db = getAdminFirestore();
    if (!db) {
      return {
        enabled: false,
        items: TESTIMONIALS,
      };
    }
    const doc = await db.collection(COLLECTION).doc(DOC_ID).get();
    if (!doc.exists) {
      return {
        enabled: false,
        items: TESTIMONIALS,
      };
    }
    const data = doc.data() as Partial<TestimonialsSettings> | undefined;
    return {
      enabled: typeof data?.enabled === 'boolean' ? data.enabled : false,
      items: Array.isArray(data?.items) && data.items.length > 0 ? data.items : TESTIMONIALS,
      updatedAt: data?.updatedAt,
    };
  } catch (err) {
    console.error('[getTestimonialsSettings] Error:', err);
    return {
      enabled: false,
      items: TESTIMONIALS,
    };
  }
}

export async function updateTestimonialsSettings(
  input: Pick<TestimonialsSettings, 'enabled' | 'items'>
): Promise<TestimonialsSettings> {
  const db = getAdminFirestore();
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const payload: TestimonialsSettings = {
    enabled: Boolean(input.enabled),
    items: (input.items || []).map((item) => ({
      name: String(item.name || '').trim(),
      role: String(item.role || '').trim(),
      rating: Math.min(5, Math.max(1, Number(item.rating) || 5)),
      quote: String(item.quote || '').trim(),
    })),
    updatedAt: Date.now(),
  };

  await db.collection(COLLECTION).doc(DOC_ID).set(payload, { merge: false });
  revalidatePath('/');
  revalidatePath('/project/[id]', 'page');
  return payload;
}
