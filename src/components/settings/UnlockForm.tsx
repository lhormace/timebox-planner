"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Asks for the password of an encrypted file.
export function UnlockForm({ onSubmit, onCancel }: { onSubmit: (password: string) => void; onCancel: () => void }) {
  const [password, setPassword] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(password);
      }}
    >
      <Input type="password" aria-label="開くファイルのパスワード" placeholder="ファイルのパスワード" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button type="submit" size="sm" disabled={!password}>開く</Button>
      <Button type="button" variant="outline" size="sm" onClick={onCancel}>やめる</Button>
    </form>
  );
}
