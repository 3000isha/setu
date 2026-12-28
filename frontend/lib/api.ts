
export const API =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export type User = {
  username: string;
  role: "admin" | "staff";
  full_name: string;
};

const TOKEN = "daansetu_token";
const USER = "daansetu_user";

export const auth = {
  token: () =>
    typeof window === "undefined"
      ? null
      : localStorage.getItem(TOKEN),

  user: (): User | null => {
    if (typeof window === "undefined") return null;

    const raw = localStorage.getItem(USER);

    try {
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  },

  save: (token: string, user: User) => {
    localStorage.setItem(TOKEN, token);
    localStorage.setItem(USER, JSON.stringify(user));
  },

  clear: () => {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(USER);
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public report?: Report
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type Issue = {
  row: number;
  type: string;
  detail: string;
};

export type Report = {
  ok: boolean;
  issues: Issue[];
  duplicates?: {
    a: string;
    b: string;
    reason: string;
  }[];
};

export async function api<T>(
  path: string,
  init: {
    method?: string;
    json?: unknown;
    form?: FormData;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};

  const token = auth.token();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let body: BodyInit | undefined;

  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  } else if (init.form) {
    body = init.form;
  }

  let res: Response;

  try {
    res = await fetch(`${API}${path}`, {
      method: init.method ?? (body ? "POST" : "GET"),
      headers,
      body,
    });
  } catch (error) {
    console.error("DaanSetu API connection error:", error);

    throw new ApiError(
      0,
      `Cannot reach the DaanSetu server at ${API}. Check that the backend is running.`
    );
  }

  if (res.status === 401 && path !== "/auth/login") {
    auth.clear();

    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  }

  if (!res.ok) {
    let detail: unknown = null;

    try {
      detail = (await res.json()).detail;
    } catch {
      // Response did not contain JSON.
    }

    const msg =
      typeof detail === "string"
        ? detail
        : (detail as { message?: string })?.message ??
          `Request failed (${res.status})`;

    throw new ApiError(
      res.status,
      msg,
      (detail as { report?: Report })?.report
    );
  }

  return res.json() as Promise<T>;
}

export const rupees = (n: number) =>
  "₹" +
  new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(n);

export const pct = (n: number) =>
  `${Math.round(n * 100)}%`;
