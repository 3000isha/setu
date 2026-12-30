
"use client";

import { useCallback, useEffect, useState } from "react";
import { api, rupees } from "@/lib/api";

type Transaction = {
  id: string;
  date: string;
  amount: number;
  channel: string;
  payer_name: string;
  payer_email: string;
  payer_phone: string;
  reference: string;
  campaign: string;
  status: string;
};

type Donor = {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  donor_type: string;
};

type TransactionResponse = {
  total: number;
  items: Transaction[];
};

type DonorResponse = {
  total: number;
  items: Donor[];
};

export default function NewDonorsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"unmatched" | "set_aside">("unmatched");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [selectedTxn, setSelectedTxn] = useState<string | null>(null);
  const [action, setAction] = useState<"add" | "link" | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");

  const [search, setSearch] = useState("");
  const [donors, setDonors] = useState<Donor[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await api<TransactionResponse>(
        `/new-donors?status=${status}&limit=100&offset=0`,
        { method: "GET" }
      );

      setTransactions(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load transactions."
      );
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  function openAdd(txn: Transaction) {
    setSelectedTxn(txn.id);
    setAction("add");
    setName(txn.payer_name || "");
    setEmail(txn.payer_email || "");
    setPhone(txn.payer_phone || "");
    setCity("");
    setError("");
    setMessage("");
  }

  function openLink(txnId: string) {
    setSelectedTxn(txnId);
    setAction("link");
    setSearch("");
    setDonors([]);
    setError("");
    setMessage("");
  }

  function closeAction() {
    setSelectedTxn(null);
    setAction(null);
    setDonors([]);
    setError("");
  }

  async function addDonor() {
    if (!selectedTxn || !name.trim()) {
      setError("Please enter the donor's name.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const result = await api<{
        ok: boolean;
        donor_id: string;
        donor_name: string;
      }>(`/transactions/${encodeURIComponent(selectedTxn)}/add-donor`, {
        json: {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim(),
        },
      });

      setMessage(
        `New donor ${result.donor_id} (${result.donor_name}) created successfully.`
      );
      closeAction();
      await loadTransactions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add donor."
      );
    } finally {
      setSaving(false);
    }
  }

  async function searchDonors() {
    setSearching(true);
    setError("");

    try {
      const result = await api<DonorResponse>(
        `/donors?q=${encodeURIComponent(search)}&limit=30&offset=0`,
        { method: "GET" }
      );

      setDonors(result.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not search donors."
      );
    } finally {
      setSearching(false);
    }
  }

  async function linkDonor(donor: Donor) {
    if (!selectedTxn) return;

    setSaving(true);
    setError("");

    try {
      await api(
        `/transactions/${encodeURIComponent(selectedTxn)}/link-donor`,
        { json: { donor_id: donor.id } }
      );

      setMessage(`Transaction linked to ${donor.name} (${donor.id}).`);
      closeAction();
      await loadTransactions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not link donor."
      );
    } finally {
      setSaving(false);
    }
  }

  async function setAside(txnId: string) {
    if (!window.confirm("Set this transaction aside for later review?")) {
      return;
    }

    setError("");
    setMessage("");

    try {
      await api(
        `/transactions/${encodeURIComponent(txnId)}/set-aside`,
        { json: {} }
      );

      setMessage("Transaction set aside successfully.");
      await loadTransactions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not set aside transaction."
      );
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-slate-500">
          DONOR MANAGEMENT
        </p>
        <h1 className="mt-1 text-3xl font-bold text-ink">
          New Donors
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Review payments that have not been linked to an existing donor.
          Add a new donor, link an existing donor, or set the payment aside.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="panel p-5">
          <p className="text-sm text-slate-500">Transactions in this queue</p>
          <p className="mt-2 text-3xl font-bold text-ink">{total}</p>
        </div>

        <div className="panel p-5">
          <p className="text-sm text-slate-500">Current queue</p>
          <p className="mt-2 text-xl font-semibold text-ink">
            {status === "unmatched" ? "Unmatched payments" : "Set aside"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setStatus("unmatched")}
          className={`rounded px-4 py-2 text-sm font-medium ${
            status === "unmatched"
              ? "bg-ink text-white"
              : "border border-slate-300 text-slate-700"
          }`}
        >
          Unmatched
        </button>

        <button
          onClick={() => setStatus("set_aside")}
          className={`rounded px-4 py-2 text-sm font-medium ${
            status === "set_aside"
              ? "bg-ink text-white"
              : "border border-slate-300 text-slate-700"
          }`}
        >
          Set aside
        </button>

        <button
          onClick={loadTransactions}
          className="btn-quiet"
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {message && (
        <div className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="panel p-6 text-sm text-slate-500">
          Loading transactions...
        </div>
      ) : transactions.length === 0 ? (
        <div className="panel p-8 text-center">
          <h2 className="font-semibold text-ink">No transactions found</h2>
          <p className="mt-2 text-sm text-slate-500">
            There are currently no transactions in this queue.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {transactions.map((txn) => (
            <div key={txn.id} className="panel space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase text-slate-500">
                    Transaction ID
                  </p>
                  <h2 className="mt-1 font-semibold text-ink">{txn.id}</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {txn.date} Â· {txn.channel || "Unknown channel"}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs text-slate-500">Payment amount</p>
                  <p className="mt-1 text-xl font-bold text-ink">
                    {rupees(txn.amount)}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-slate-500">Payer name</p>
                  <p className="font-medium">{txn.payer_name || "Not provided"}</p>
                </div>

                <div>
                  <p className="text-slate-500">Email</p>
                  <p className="font-medium">{txn.payer_email || "Not provided"}</p>
                </div>

                <div>
                  <p className="text-slate-500">Phone</p>
                  <p className="font-medium">{txn.payer_phone || "Not provided"}</p>
                </div>

                <div>
                  <p className="text-slate-500">Campaign</p>
                  <p className="font-medium">{txn.campaign || "Unassigned"}</p>
                </div>

                <div>
                  <p className="text-slate-500">Payment reference</p>
                  <p className="break-all font-medium">{txn.reference || "Not provided"}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                <button
                  className="btn-primary"
                  onClick={() => openAdd(txn)}
                >
                  Add as New Donor
                </button>

                <button
                  className="btn-quiet"
                  onClick={() => openLink(txn.id)}
                >
                  Match Existing Donor
                </button>

                {status === "unmatched" && (
                  <button
                    className="btn-quiet"
                    onClick={() => setAside(txn.id)}
                  >
                    Set Aside
                  </button>
                )}
              </div>

              {selectedTxn === txn.id && action === "add" && (
                <div className="space-y-3 rounded border border-slate-200 bg-slate-50 p-4">
                  <h3 className="font-semibold text-ink">
                    Create new donor profile
                  </h3>

                  <p className="text-xs text-slate-500">
                    Verify the payer details before creating the donor profile.
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm">
                      Donor name *
                      <input
                        className="mt-1 w-full rounded border border-slate-300 bg-white p-2"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter donor name"
                      />
                    </label>

                    <label className="text-sm">
                      Email
                      <input
                        className="mt-1 w-full rounded border border-slate-300 bg-white p-2"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter email"
                      />
                    </label>

                    <label className="text-sm">
                      Phone
                      <input
                        className="mt-1 w-full rounded border border-slate-300 bg-white p-2"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Enter phone"
                      />
                    </label>

                    <label className="text-sm">
                      City
                      <input
                        className="mt-1 w-full rounded border border-slate-300 bg-white p-2"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Enter city"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      className="btn-primary"
                      onClick={addDonor}
                      disabled={saving || !name.trim()}
                    >
                      {saving ? "Saving..." : "Confirm & Create Donor"}
                    </button>

                    <button className="btn-quiet" onClick={closeAction}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {selectedTxn === txn.id && action === "link" && (
                <div className="space-y-3 rounded border border-slate-200 bg-slate-50 p-4">
                  <h3 className="font-semibold text-ink">
                    Search existing donors
                  </h3>

                  <div className="flex flex-wrap gap-2">
                    <input
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-white p-2 text-sm"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by name, email, phone or donor ID"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") searchDonors();
                      }}
                    />

                    <button
                      className="btn-primary"
                      onClick={searchDonors}
                      disabled={searching}
                    >
                      {searching ? "Searching..." : "Search"}
                    </button>
                  </div>

                  {donors.map((donor) => (
                    <div
                      key={donor.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-white p-3"
                    >
                      <div className="text-sm">
                        <p className="font-semibold text-ink">{donor.name}</p>
                        <p className="text-slate-500">
                          {donor.id} Â· {donor.email || donor.phone || "No contact details"}
                        </p>
                      </div>

                      <button
                        className="btn-primary"
                        onClick={() => linkDonor(donor)}
                        disabled={saving}
                      >
                        {saving ? "Linking..." : "Link this donor"}
                      </button>
                    </div>
                  ))}

                  <button className="btn-quiet" onClick={closeAction}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Showing up to 100 transactions. Original payment records are retained
        when a donor is created or linked.
      </p>
    </div>
  );
}

