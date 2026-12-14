"use client";

import React, { useEffect, useState } from "react";
import type { Testimonial } from "@/data/testimonials";
import { Plus, Trash2, Save, CheckCircle2, AlertCircle } from "lucide-react";

export default function AdminTestimonialsPage() {
  const [enabled, setEnabled] = useState(false);
  const [items, setItems] = useState<Testimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/testimonials");
        if (!res.ok) throw new Error("Failed to load testimonials");
        const data = (await res.json()) as { enabled?: boolean; items?: Testimonial[] };
        if (active) {
          setEnabled(Boolean(data.enabled));
          setItems(Array.isArray(data.items) ? data.items : []);
        }
      } catch (err: any) {
        if (active) {
          setStatus({ type: "error", text: err?.message || "Failed to load testimonials" });
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/testimonials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, items }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err?.error || "Failed to save testimonials");
      }
      const updated = (await res.json()) as { enabled?: boolean; items?: Testimonial[] };
      setEnabled(Boolean(updated.enabled));
      setItems(Array.isArray(updated.items) ? updated.items : []);
      setStatus({ type: "success", text: "Testimonials settings saved." });
    } catch (err: any) {
      setStatus({ type: "error", text: err?.message || "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  const updateItem = (index: number, patch: Partial<Testimonial>) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        name: "",
        role: "",
        rating: 5,
        quote: "",
      },
    ]);
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "1.5rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            flexWrap: "wrap",
            marginBottom: "1.5rem",
          }}
        >
          <div>
            <h1 style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a", margin: 0 }}>
              Testimonials
            </h1>
            <p style={{ color: "#64748b", margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
              Control whether the Testimonials section is shown on the website and edit its content.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
              background: "#ec4d00",
              color: "#fff",
              border: "none",
              borderRadius: "8px",
              padding: "0.65rem 1.2rem",
              fontWeight: 600,
              cursor: saving || loading ? "not-allowed" : "pointer",
              opacity: saving || loading ? 0.7 : 1,
            }}
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>

        {status && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.75rem 1rem",
              borderRadius: "8px",
              marginBottom: "1.25rem",
              background: status.type === "success" ? "#ecfdf5" : "#fef2f2",
              color: status.type === "success" ? "#065f46" : "#991b1b",
              border: `1px solid ${status.type === "success" ? "#a7f3d0" : "#fecaca"}`,
              fontSize: "0.9rem",
            }}
          >
            {status.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{status.text}</span>
          </div>
        )}

        {loading ? (
          <div style={{ padding: "2rem", textAlign: "center", color: "#64748b" }}>
            Loading testimonials...
          </div>
        ) : (
          <>
            <div
              style={{
                background: "#fff",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "1.25rem",
                marginBottom: "1.5rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "1rem" }}>
                  Show Testimonials Section on Website
                </div>
                <div style={{ color: "#64748b", fontSize: "0.875rem", marginTop: "0.25rem" }}>
                  When turned off (default), the Testimonials section is hidden across all pages.
                </div>
              </div>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  cursor: "pointer",
                  fontWeight: 600,
                  color: enabled ? "#ec4d00" : "#64748b",
                }}
              >
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  style={{ width: 18, height: 18, accentColor: "#ec4d00", cursor: "pointer" }}
                />
                {enabled ? "Visible" : "Hidden"}
              </label>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
              }}
            >
              <h2 style={{ fontSize: "1.125rem", fontWeight: 600, color: "#0f172a", margin: 0 }}>
                Testimonial Cards ({items.length})
              </h2>
              <button
                type="button"
                onClick={addItem}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  background: "#0f172a",
                  color: "#fff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "0.5rem 0.9rem",
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Plus size={16} />
                Add Testimonial
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {items.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    padding: "1.25rem",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "1rem",
                    }}
                  >
                    <span style={{ fontWeight: 600, color: "#475569", fontSize: "0.875rem" }}>
                      Testimonial #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        background: "transparent",
                        color: "#dc2626",
                        border: "1px solid #fecaca",
                        borderRadius: "6px",
                        padding: "0.35rem 0.65rem",
                        fontSize: "0.8rem",
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "1rem",
                      marginBottom: "1rem",
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: "block",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          color: "#334155",
                          marginBottom: "0.35rem",
                        }}
                      >
                        Name
                      </label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => updateItem(idx, { name: e.target.value })}
                        placeholder="e.g. Rajesh Malhotra"
                        style={{
                          width: "100%",
                          padding: "0.55rem 0.75rem",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.9rem",
                        }}
                      />
                    </div>

                    <div>
                      <label
                        style={{
                          display: "block",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          color: "#334155",
                          marginBottom: "0.35rem",
                        }}
                      >
                        Role / Location
                      </label>
                      <input
                        type="text"
                        value={item.role}
                        onChange={(e) => updateItem(idx, { role: e.target.value })}
                        placeholder="e.g. Residential customer"
                        style={{
                          width: "100%",
                          padding: "0.55rem 0.75rem",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.9rem",
                        }}
                      />
                    </div>

                    <div>
                      <label
                        style={{
                          display: "block",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          color: "#334155",
                          marginBottom: "0.35rem",
                        }}
                      >
                        Rating (1–5)
                      </label>
                      <select
                        value={item.rating}
                        onChange={(e) => updateItem(idx, { rating: Number(e.target.value) })}
                        style={{
                          width: "100%",
                          padding: "0.55rem 0.75rem",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.9rem",
                          background: "#fff",
                        }}
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} Star{n > 1 ? "s" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        color: "#334155",
                        marginBottom: "0.35rem",
                      }}
                    >
                      Quote
                    </label>
                    <textarea
                      rows={3}
                      value={item.quote}
                      onChange={(e) => updateItem(idx, { quote: e.target.value })}
                      placeholder="Customer testimonial quote..."
                      style={{
                        width: "100%",
                        padding: "0.55rem 0.75rem",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "0.9rem",
                        resize: "vertical",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
  );
}
