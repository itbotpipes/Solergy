import { z } from 'zod';

const imageUrlOrPath = z
  .string()
  .refine(
    (val) => !val || val.startsWith('/') || /^https?:\/\//.test(val),
    'Must be a valid URL or relative path starting with /'
  )
  .optional()
  .or(z.literal(''));

export const seoSchema = z.object({
  pageKey: z.string().min(1, 'Page key is required').max(150),
  pageTitle: z.string().min(2, 'Page title must be at least 2 characters').max(120),
  metaDescription: z.string().min(10, 'Description must be at least 10 characters').max(320),
  canonicalUrl: z.string().url('Must be a valid URL').optional().or(z.literal('')),
  robotsIndex: z.boolean().default(true),
  robotsFollow: z.boolean().default(true),
  ogTitle: z.string().max(120).optional().or(z.literal('')),
  ogDescription: z.string().max(320).optional().or(z.literal('')),
  ogImage: imageUrlOrPath,
  twitterTitle: z.string().max(120).optional().or(z.literal('')),
  twitterDescription: z.string().max(320).optional().or(z.literal('')),
  twitterImage: imageUrlOrPath,
  keywords: z.string().max(300).optional().or(z.literal('')),
  structuredDataJson: z.string().optional().or(z.literal('')),
});

export type SEOInput = z.infer<typeof seoSchema>;
