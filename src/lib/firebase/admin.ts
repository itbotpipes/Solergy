/**
 * Web-standard Cloud Firestore & Firebase Auth REST client using Web Crypto (RS256).
 * Compatible with Cloudflare Workers (workerd), Edge Runtime, and Node.js
 * with zero dependency on the Node-only `firebase-admin` SDK.
 */

export interface DocumentSnapshot {
  id: string;
  exists: boolean;
  ref: DocumentReference;
  data(): Record<string, any> | undefined;
}

export type QueryDocumentSnapshot = DocumentSnapshot;

export interface QuerySnapshot {
  empty: boolean;
  size: number;
  docs: DocumentSnapshot[];
}

export type WhereFilterOp =
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'array-contains'
  | 'in';

export type OrderByDirection = 'asc' | 'desc';

interface WhereClause {
  field: string;
  op: WhereFilterOp;
  value: unknown;
}

interface OrderByClause {
  field: string;
  direction: OrderByDirection;
}

interface FirestoreCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function getCredentials(): FirestoreCredentials | null {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (privateKey) {
    privateKey = privateKey.replace(/^"|"$/g, '').replace(/\\n/g, '\n');
  }

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

// ---- Web Crypto OAuth2 Access Token Cache ----

let cachedToken: { token: string; expiresAt: number; cacheKey: string } | null = null;
let cachedCryptoKey: { key: CryptoKey; pem: string } | null = null;

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeStr(str: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(str));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  if (cachedCryptoKey && cachedCryptoKey.pem === pem) {
    return cachedCryptoKey.key;
  }
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(pem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  cachedCryptoKey = { key, pem };
  return key;
}

async function signJwt(
  payload: Record<string, unknown>,
  privateKeyPem: string
): Promise<string> {
  const header = base64UrlEncodeStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = base64UrlEncodeStr(JSON.stringify(payload));
  const signingInput = `${header}.${body}`;
  const key = await importPrivateKey(privateKeyPem);
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput)
  );
  return `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(signature))}`;
}

async function getAccessToken(creds: FirestoreCredentials): Promise<string> {
  const cacheKey = `${creds.projectId}:${creds.clientEmail}`;
  const now = Math.floor(Date.now() / 1000);

  if (cachedToken && cachedToken.cacheKey === cacheKey && cachedToken.expiresAt > now + 60) {
    return cachedToken.token;
  }

  const assertion = await signJwt(
    {
      iss: creds.clientEmail,
      sub: creds.clientEmail,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
      scope:
        'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit',
    },
    creds.privateKey
  );

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent(
      'urn:ietf:params:oauth:grant-type:jwt-bearer'
    )}&assertion=${encodeURIComponent(assertion)}`,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google OAuth token exchange failed (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as { access_token: string; expires_in?: number };
  cachedToken = {
    token: json.access_token,
    expiresAt: now + (json.expires_in || 3600),
    cacheKey,
  };
  return cachedToken.token;
}

// ---- Firestore Value Serialization ----

type FsValue = Record<string, any>;

function toFsValue(val: unknown): FsValue | undefined {
  if (val === undefined) return undefined;
  if (val === null) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val) && Number.isSafeInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    const values = val.map(toFsValue).filter((v): v is FsValue => v !== undefined);
    return { arrayValue: { values } };
  }
  if (typeof val === 'object') {
    return { mapValue: { fields: toFsFields(val as Record<string, unknown>) } };
  }
  return { stringValue: String(val) };
}

function toFsFields(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    const encoded = toFsValue(v);
    if (encoded !== undefined) {
      fields[k] = encoded;
    }
  }
  return fields;
}

function fromFsValue(val: FsValue): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const vals = val.arrayValue?.values;
    return Array.isArray(vals) ? vals.map(fromFsValue) : [];
  }
  if ('mapValue' in val) {
    return fromFsFields(val.mapValue?.fields || {});
  }
  return undefined;
}

function fromFsFields(fields?: Record<string, FsValue>): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFsValue(v);
  }
  return out;
}

function encodeDocPath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

const OP_MAP: Record<WhereFilterOp, string> = {
  '==': 'EQUAL',
  '!=': 'NOT_EQUAL',
  '<': 'LESS_THAN',
  '<=': 'LESS_THAN_OR_EQUAL',
  '>': 'GREATER_THAN',
  '>=': 'GREATER_THAN_OR_EQUAL',
  'array-contains': 'ARRAY_CONTAINS',
  in: 'IN',
};

// ---- Firestore REST Query / Collection / Document / Batch Classes ----

export class DocumentReference {
  private readonly client: RestFirestore;
  public readonly id: string;
  public readonly path: string;

  constructor(client: RestFirestore, path: string) {
    this.client = client;
    this.path = path;
    const parts = path.split('/').filter(Boolean);
    this.id = parts[parts.length - 1] || '';
  }

  collection(subcollection: string): CollectionReference {
    return new CollectionReference(this.client, `${this.path}/${subcollection}`);
  }

  async get(): Promise<DocumentSnapshot> {
    const res = await this.client.request(`documents/${encodeDocPath(this.path)}`, {
      method: 'GET',
      allow404: true,
    });
    if (!res) {
      return {
        id: this.id,
        exists: false,
        ref: this,
        data: () => undefined,
      };
    }
    const decoded = fromFsFields(res.fields);
    return {
      id: this.id,
      exists: true,
      ref: this,
      data: () => decoded,
    };
  }

  async set(data: Record<string, any>, options?: { merge?: boolean }): Promise<void> {
    const fields = toFsFields(data);
    let url = `documents/${encodeDocPath(this.path)}`;
    if (options?.merge) {
      const keys = Object.keys(fields);
      if (keys.length > 0) {
        const mask = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
        url += `?${mask}`;
      }
    }
    await this.client.request(url, {
      method: 'PATCH',
      body: { fields },
    });
  }

  async update(data: Record<string, any>): Promise<void> {
    const fields = toFsFields(data);
    const keys = Object.keys(fields);
    if (keys.length === 0) return;
    const mask = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
    await this.client.request(
      `documents/${encodeDocPath(this.path)}?currentDocument.exists=true&${mask}`,
      {
        method: 'PATCH',
        body: { fields },
      }
    );
  }

  async delete(): Promise<void> {
    await this.client.request(`documents/${encodeDocPath(this.path)}`, {
      method: 'DELETE',
      allow404: true,
    });
  }
}

export class Query {
  protected readonly client: RestFirestore;
  public readonly path: string;
  protected readonly wheres: WhereClause[];
  protected readonly orders: OrderByClause[];
  protected readonly limitCount?: number;

  constructor(
    client: RestFirestore,
    path: string,
    wheres: WhereClause[] = [],
    orders: OrderByClause[] = [],
    limitCount?: number
  ) {
    this.client = client;
    this.path = path;
    this.wheres = wheres;
    this.orders = orders;
    this.limitCount = limitCount;
  }

  where(field: string, op: WhereFilterOp, value: unknown): Query {
    return new Query(
      this.client,
      this.path,
      [...this.wheres, { field, op, value }],
      this.orders,
      this.limitCount
    );
  }

  orderBy(field: string, direction: OrderByDirection = 'asc'): Query {
    return new Query(
      this.client,
      this.path,
      this.wheres,
      [...this.orders, { field, direction }],
      this.limitCount
    );
  }

  limit(n: number): Query {
    return new Query(this.client, this.path, this.wheres, this.orders, n);
  }

  async get(): Promise<QuerySnapshot> {
    if (this.wheres.length === 0 && this.orders.length === 0) {
      const docs: DocumentSnapshot[] = [];
      let pageToken: string | undefined;
      do {
        const pageSize = this.limitCount ? Math.min(this.limitCount - docs.length, 300) : 300;
        const params = new URLSearchParams({ pageSize: String(pageSize) });
        if (pageToken) params.set('pageToken', pageToken);

        const res = await this.client.request(
          `documents/${encodeDocPath(this.path)}?${params.toString()}`,
          { method: 'GET', allow404: true }
        );
        const list = res?.documents || [];
        for (const item of list) {
          const docId = (item.name as string).split('/').pop() || '';
          const decoded = fromFsFields(item.fields);
          const ref = new DocumentReference(this.client, `${this.path}/${docId}`);
          docs.push({
            id: docId,
            exists: true,
            ref,
            data: () => decoded,
          });
          if (this.limitCount && docs.length >= this.limitCount) break;
        }
        pageToken =
          this.limitCount && docs.length >= this.limitCount ? undefined : res?.nextPageToken;
      } while (pageToken);

      return { empty: docs.length === 0, size: docs.length, docs };
    }

    const segments = this.path.split('/').filter(Boolean);
    const collectionId = segments[segments.length - 1]!;
    const parentSegments = segments.slice(0, -1);
    const parentEndpoint =
      parentSegments.length > 0
        ? `documents/${encodeDocPath(parentSegments.join('/'))}:runQuery`
        : 'documents:runQuery';

    const structuredQuery: Record<string, any> = {
      from: [{ collectionId }],
    };

    if (this.wheres.length === 1) {
      const w = this.wheres[0]!;
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: w.field },
          op: OP_MAP[w.op],
          value: toFsValue(w.value),
        },
      };
    } else if (this.wheres.length > 1) {
      structuredQuery.where = {
        compositeFilter: {
          op: 'AND',
          filters: this.wheres.map((w) => ({
            fieldFilter: {
              field: { fieldPath: w.field },
              op: OP_MAP[w.op],
              value: toFsValue(w.value),
            },
          })),
        },
      };
    }

    if (this.orders.length > 0) {
      structuredQuery.orderBy = this.orders.map((o) => ({
        field: { fieldPath: o.field },
        direction: o.direction === 'desc' ? 'DESCENDING' : 'ASCENDING',
      }));
    }

    if (this.limitCount !== undefined) {
      structuredQuery.limit = this.limitCount;
    }

    try {
      const rows = (await this.client.request(parentEndpoint, {
        method: 'POST',
        body: { structuredQuery },
      })) as Array<{ document?: { name: string; fields?: Record<string, FsValue> } }>;

      const docs: DocumentSnapshot[] = [];
      for (const row of rows || []) {
        if (!row.document) continue;
        const docId = row.document.name.split('/').pop() || '';
        const decoded = fromFsFields(row.document.fields);
        const ref = new DocumentReference(this.client, `${this.path}/${docId}`);
        docs.push({
          id: docId,
          exists: true,
          ref,
          data: () => decoded,
        });
      }

      return { empty: docs.length === 0, size: docs.length, docs };
    } catch (err: any) {
      // Fallback: if Firestore composite index is not deployed, fetch collection and filter/sort in-memory
      if (typeof err?.message === 'string' && err.message.includes('FAILED_PRECONDITION')) {
        const baseSnap = await new Query(this.client, this.path).get();
        let filtered = baseSnap.docs.filter((doc) => {
          const d = doc.data() || {};
          return this.wheres.every((w) => {
            const val = d[w.field];
            if (w.op === '==') return val === w.value;
            if (w.op === '!=') return val !== w.value;
            if (w.op === '<') return val < (w.value as any);
            if (w.op === '<=') return val <= (w.value as any);
            if (w.op === '>') return val > (w.value as any);
            if (w.op === '>=') return val >= (w.value as any);
            if (w.op === 'array-contains') return Array.isArray(val) && val.includes(w.value);
            if (w.op === 'in') return Array.isArray(w.value) && w.value.includes(val);
            return true;
          });
        });

        for (let i = this.orders.length - 1; i >= 0; i--) {
          const ord = this.orders[i]!;
          filtered.sort((a, b) => {
            const av = (a.data() || {})[ord.field];
            const bv = (b.data() || {})[ord.field];
            if (av === bv) return 0;
            if (av === undefined || av === null) return 1;
            if (bv === undefined || bv === null) return -1;
            const cmp = av < bv ? -1 : 1;
            return ord.direction === 'desc' ? -cmp : cmp;
          });
        }

        if (this.limitCount !== undefined) {
          filtered = filtered.slice(0, this.limitCount);
        }

        return { empty: filtered.length === 0, size: filtered.length, docs: filtered };
      }
      throw err;
    }
  }
}

export class CollectionReference extends Query {
  constructor(client: RestFirestore, path: string) {
    super(client, path);
  }

  doc(docId: string): DocumentReference {
    return new DocumentReference(this.client, `${this.path}/${docId}`);
  }

  async add(data: Record<string, any>): Promise<DocumentReference> {
    const res = await this.client.request(`documents/${encodeDocPath(this.path)}`, {
      method: 'POST',
      body: { fields: toFsFields(data) },
    });
    const docId = (res.name as string).split('/').pop() || '';
    return new DocumentReference(this.client, `${this.path}/${docId}`);
  }
}

interface BatchWriteItem {
  type: 'set' | 'delete';
  ref: DocumentReference;
  data?: Record<string, any>;
  merge?: boolean;
}

export class WriteBatch {
  private readonly client: RestFirestore;
  private writes: BatchWriteItem[] = [];

  constructor(client: RestFirestore) {
    this.client = client;
  }

  set(ref: DocumentReference, data: Record<string, any>, options?: { merge?: boolean }): this {
    this.writes.push({ type: 'set', ref, data, merge: options?.merge });
    return this;
  }

  delete(ref: DocumentReference): this {
    this.writes.push({ type: 'delete', ref });
    return this;
  }

  async commit(): Promise<void> {
    if (this.writes.length === 0) return;

    const baseDocPath = `projects/${this.client.projectId}/databases/(default)/documents`;
    const payloadWrites = this.writes.map((w) => {
      const fullName = `${baseDocPath}/${encodeDocPath(w.ref.path)}`;
      if (w.type === 'delete') {
        return { delete: fullName };
      }
      const fields = toFsFields(w.data || {});
      const keys = Object.keys(fields);
      return {
        update: { name: fullName, fields },
        ...(w.merge && keys.length > 0 ? { updateMask: { fieldPaths: keys } } : {}),
      };
    });

    await this.client.request('documents:commit', {
      method: 'POST',
      body: { writes: payloadWrites },
    });
    this.writes = [];
  }
}

export class RestFirestore {
  private readonly creds: FirestoreCredentials;
  public readonly projectId: string;

  constructor(creds: FirestoreCredentials) {
    this.creds = creds;
    this.projectId = creds.projectId;
  }

  collection(path: string): CollectionReference {
    return new CollectionReference(this, path);
  }

  batch(): WriteBatch {
    return new WriteBatch(this);
  }

  async request(
    endpoint: string,
    opts: { method: string; body?: unknown; allow404?: boolean }
  ): Promise<any> {
    const token = await getAccessToken(this.creds);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      this.creds.projectId
    )}/databases/(default)/${endpoint}`;

    const res = await fetch(url, {
      method: opts.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });

    if (opts.allow404 && res.status === 404) {
      return null;
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Firestore REST ${opts.method} ${endpoint} failed (${res.status}): ${text}`);
    }

    const text = await res.text();
    return text ? JSON.parse(text) : {};
  }
}

export class RestAuth {
  private readonly creds: FirestoreCredentials;

  constructor(creds: FirestoreCredentials) {
    this.creds = creds;
  }

  async getUserByEmail(email: string): Promise<{ uid: string; email?: string; displayName?: string }> {
    const token = await getAccessToken(this.creds);
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(
        this.creds.projectId
      )}/accounts:lookup`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: [email] }),
        cache: 'no-store',
      }
    );

    if (!res.ok) {
      throw new Error(`Identity Toolkit lookup failed (${res.status})`);
    }

    const data = (await res.json()) as {
      users?: Array<{ localId: string; email?: string; displayName?: string }>;
    };
    const user = data.users?.[0];
    if (!user) {
      throw new Error('User not found');
    }
    return { uid: user.localId, email: user.email, displayName: user.displayName };
  }

  async createCustomToken(uid: string, claims?: Record<string, unknown>): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return signJwt(
      {
        iss: this.creds.clientEmail,
        sub: this.creds.clientEmail,
        aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
        iat: now,
        exp: now + 3600,
        uid,
        ...(claims ? { claims } : {}),
      },
      this.creds.privateKey
    );
  }

  async verifyIdToken(idToken: string): Promise<{ uid: string; email?: string }> {
    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!apiKey) {
      throw new Error('Firebase API key missing');
    }
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      throw new Error('Invalid ID token');
    }
    const data = (await res.json()) as {
      users?: Array<{ localId: string; email?: string }>;
    };
    const user = data.users?.[0];
    if (!user) {
      throw new Error('Token user not found');
    }
    return { uid: user.localId, email: user.email };
  }

  async verifySessionCookie(sessionCookie: string, _checkRevoked?: boolean): Promise<{ uid: string; email?: string }> {
    return this.verifyIdToken(sessionCookie);
  }
}

export type Firestore = RestFirestore;
export type Auth = RestAuth;

let cachedFirestore: RestFirestore | null = null;
let cachedAuth: RestAuth | null = null;
let cachedCredKey = '';

export function getAdminFirestore(): RestFirestore | null {
  const creds = getCredentials();
  if (!creds) return null;
  const key = `${creds.projectId}:${creds.clientEmail}`;
  if (!cachedFirestore || cachedCredKey !== key) {
    cachedFirestore = new RestFirestore(creds);
    cachedCredKey = key;
  }
  return cachedFirestore;
}

export function getAdminAuth(): RestAuth | null {
  const creds = getCredentials();
  if (!creds) return null;
  const key = `${creds.projectId}:${creds.clientEmail}`;
  if (!cachedAuth || cachedCredKey !== key) {
    cachedAuth = new RestAuth(creds);
    cachedCredKey = key;
  }
  return cachedAuth;
}

export function getFirebaseAdminApp(): null {
  return null;
}
