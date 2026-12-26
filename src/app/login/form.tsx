"use client";
import { useActionState } from "react";
import { loginAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, {});
  return (
    <Card>
      <CardContent className="pt-5">
        <form action={action} className="grid gap-4">
          <input type="hidden" name="next" value={next} />
          <Field label="نام کاربری" htmlFor="username"><Input name="username" id="username" defaultValue="admin" autoComplete="username" dir="ltr" required /></Field>
          <Field label="رمز عبور" htmlFor="password" error={state.error}>
            <Input id="password" name="password" type="password" autoComplete="current-password" required autoFocus dir="ltr" aria-invalid={!!state.error} />
          </Field>
          <Button type="submit" disabled={pending}>{pending ? "در حال ورود…" : "ورود"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
