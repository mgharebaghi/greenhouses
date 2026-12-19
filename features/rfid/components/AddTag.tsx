"use client";

import { useEffect, useRef, useState } from "react";
import type { InputRef } from "antd";
import FormModal from "@/shared/components/FormModal";
import {
  Form,
  FormActions,
  FormGrid,
  FormItem,
  Input,
  Select,
  FieldFeedback,
} from "@/shared/components/FormControls";
import useSavedForm from "@/shared/forms/useSavedForm";
import { toLatinDigits } from "@/shared/utils/digits";
import { tagExists, registerTag, updateTag } from "../actions";
import { statuses, types, type TagRow } from "../domain/tag";

const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
const epcPattern = /^(?:[A-F0-9]{2}){1,50}$/;

export default function AddTag({
  record,
  open,
  afterClose,
  close,
  refresh,
}: {
  record?: TagRow;
  open: boolean;
  afterClose: () => void;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const inputRef = useRef<InputRef>(null);
  const directScan = useRef<"untouched" | "entered" | "confirmed">("untouched");
  const [kind, setKind] = useState<string>(record?.kind ?? types[0]);
  const [status, setStatus] = useState<string>(record?.status ?? statuses[0]);
  const [code, setCode] = useState(record?.code ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState("");
  const epc = toLatinDigits(code).trim().toUpperCase();
  const valid = epcPattern.test(epc);
  const recordId = record?.ID;

  useEffect(() => {
    if (!open || !valid) return;
    let current = true;
    const timer = setTimeout(() => {
      void tagExists(epc, recordId)
        .then((found) => {
          if (current) setDuplicate(found ? epc : "");
        })
        .catch(() => {
          if (current) setDuplicate("");
        });
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, epc, valid, recordId]);

  const repeated = !!duplicate && duplicate === epc;
  const invalid = !!epc && !valid;
  const saved = useSavedForm();
  const locked = busy || !!saved.saved;

  async function save() {
    if (locked || repeated || !valid) return;
    setBusy(true);
    setError("");
    try {
      const input = {
        code: epc,
        kind,
        status,
        directScan: directScan.current === "confirmed",
      };
      const result = record
        ? await updateTag(record.ID, input)
        : await registerTag(input);
      if (result.status === "error") setError(result.message);
      else await saved.complete(result.message, refresh, close);
    } catch {
      setError("ثبت تأیید نشد. فهرست تگ‌ها را بررسی کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormModal
      open={open}
      afterClose={afterClose}
      description="تگ را بگیرید تا کد در کادر وارد شود، یا کد را دستی وارد کنید."
      heading={record ? "ویرایش تگ RFID" : "افزودن تگ RFID"}
      savedForm={saved}
      onClose={close}
      busy={busy}
      afterOpenChange={(open) => {
        if (open) inputRef.current?.focus({ preventScroll: true });
      }}
    >
      <Form
        layout="vertical"
        requiredMark={false}
        onFinish={save}
        actions={
          <FormActions
            editing={!!record}
            loading={busy}
            onCancel={close}
            submitDisabled={repeated || !valid}
            message={
              error && !repeated ? { status: "error", message: error } : null
            }
          />
        }
      >
        <FormGrid title="مشخصات تگ">
          <FormItem
            className="record-form-wide"
            label="کد تگ"
            htmlFor="rfid-code"
            validateStatus={repeated || invalid ? "error" : undefined}
            help={
              repeated ? (
                <FieldFeedback message="این تگ قبلاً ثبت شده است. تگ دیگری بخوانید." />
              ) : invalid ? (
                <FieldFeedback message="کد باید تعداد زوجی از ارقام ۰ تا ۹ و حروف A تا F داشته باشد." />
              ) : undefined
            }
          >
            <Input
              ref={inputRef}
              autoFocus
              dir="ltr"
              id="rfid-code"
              className="font-mono"
              placeholder="EPC"
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              value={code}
              disabled={locked}
              onFocus={(event) => event.currentTarget.select()}
              onMouseDown={(event) => {
                const input = event.currentTarget;
                // Preserve a full selection before the browser places the caret.
                if (
                  event.button === 0 &&
                  !event.shiftKey &&
                  input === input.ownerDocument.activeElement &&
                  input.value.length > 0 &&
                  input.selectionStart === 0 &&
                  input.selectionEnd === input.value.length
                ) {
                  event.preventDefault();
                }
              }}
              onClick={(event) => {
                const input = event.currentTarget;
                // An ordinary click collapses the selection after focus.
                if (input.selectionStart === input.selectionEnd) input.select();
              }}
              onChange={(event) => {
                directScan.current = "entered";
                setCode(toLatinDigits(event.target.value).toUpperCase());
                setError("");
              }}
              onPressEnter={(event) => {
                // Select the completed read so the next read replaces it.
                event.preventDefault();
                if (
                  directScan.current === "entered" &&
                  valid &&
                  !event.nativeEvent.isComposing
                ) {
                  directScan.current = "confirmed";
                }
                event.currentTarget.select();
              }}
            />
          </FormItem>
          <FormItem label="نوع تگ" htmlFor="rfid-kind">
            <Select
              id="rfid-kind"
              className="w-full"
              disabled={locked}
              options={options(types)}
              value={kind}
              onChange={setKind}
            />
          </FormItem>
          <FormItem label="وضعیت" htmlFor="rfid-status">
            <Select
              id="rfid-status"
              className="w-full"
              disabled={locked}
              options={options(statuses)}
              value={status}
              onChange={setStatus}
            />
          </FormItem>
        </FormGrid>
      </Form>
    </FormModal>
  );
}
