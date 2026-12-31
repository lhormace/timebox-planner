import { useState } from "react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { canPass, getAcceptanceDays, getAcceptanceState, roundsOf } from "@/lib/acceptance";
import { getOrderDue } from "@/lib/contracts";
import { getMemberFullName } from "@/lib/member";
import { Result } from "@/lib/result";
import { Deliverable, Submission, TestResult } from "@/types/contracts";
import { Button } from "@/components/ui/button";
import { Card, EntryForm, Field, inputClass, RemoveButton } from "@/components/contracts/fields";
import { DefectTable } from "@/components/contracts/DefectTable";
import { DependencyEditor } from "@/components/task/DependencyEditor";

const RESULT_LABEL: Record<TestResult["result"], string> = {
  pass: "合格",
  fail: "不合格",
  blocked: "実施不可",
};

function Round({ submission, latest, today }: { submission: Submission; latest: boolean; today: string }) {
  const { testCases, testResults, defects, updateSubmission } = usePlannerStore();

  const judge = (patch: Partial<Submission>): Result<void> => {
    const next = { ...submission, ...patch };
    const pass = canPass({ submission: next, cases: testCases, results: testResults, defects });
    if (next.result === "passed" && pass.ok && pass.warnings.length > 0) {
      if (!confirm(`${pass.warnings.join("\n")}\nこのまま合格にしますか？`)) return { ok: true, value: undefined };
    }
    const result = updateSubmission(submission.id, patch);
    const undecided = defects.filter(
      (d) => d.deliverableId === submission.deliverableId && d.cause === "undecided"
    ).length;
    if (result.ok && next.result === "rejected" && submission.result !== "rejected" && undecided > 0) {
      alert(`原因が未判定の不具合が${undecided}件あります`);
    }
    return result;
  };

  return (
    <div className="space-y-1 rounded bg-gray-50 p-2 text-xs">
      <p className="font-medium text-gray-700">
        {submission.round}回目：受領 {submission.receivedOn}
        {submission.testStartedOn && ` ／ 試験開始 ${submission.testStartedOn}`}
        {submission.judgedOn && ` ／ 判定 ${submission.judgedOn}`}
        {submission.result && `（${submission.result === "passed" ? "合格" : "差し戻し"}）`}
        {submission.resubmitDue && submission.result === "rejected" && ` ／ 再納品の予定 ${submission.resubmitDue}`}
      </p>
      {latest && (
        <EntryForm
          key={`${submission.id}-${submission.result ?? ""}`}
          keep
          submitLabel="この回を保存"
          onSubmit={(v) =>
            judge({
              testStartedOn: v.optional("testStartedOn"),
              judgedOn: v.optional("judgedOn"),
              result: (v.optional("result") as Submission["result"]) ?? undefined,
              resubmitDue: v.optional("resubmitDue"),
              note: v.optional("note"),
            })
          }
        >
          <Field label="試験の開始日" name="testStartedOn" type="date" defaultValue={submission.testStartedOn} />
          <label className="grid gap-0.5 text-[11px] text-gray-500">
            判定
            <select name="result" className={inputClass} defaultValue={submission.result ?? ""}>
              <option value="">判定前</option>
              <option value="passed">合格</option>
              <option value="rejected">差し戻し</option>
            </select>
          </label>
          <Field label="判定日" name="judgedOn" type="date" defaultValue={submission.judgedOn ?? (submission.testStartedOn ? today : undefined)} />
          <Field label="再納品の予定日（差し戻し）" name="resubmitDue" type="date" defaultValue={submission.resubmitDue} />
          <Field label="メモ" name="note" defaultValue={submission.note} />
        </EntryForm>
      )}
    </div>
  );
}

function TestCases({ deliverable, rounds, today }: { deliverable: Deliverable; rounds: Submission[]; today: string }) {
  const { testCases, testResults, members, addTestCase, removeTestCase, setTestResult } = usePlannerStore();
  const [testerId, setTesterId] = useState("");
  const cases = testCases
    .filter((c) => c.deliverableId === deliverable.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const latest = rounds.at(-1);
  const resultIn = (s: Submission, caseId: string) =>
    testResults.find((r) => r.submissionId === s.id && r.testCaseId === caseId)?.result;

  return (
    <Card title="試験の項目と結果">
      {latest && !deliverable.acceptedOn && (
        <label className="flex items-center gap-2 text-[11px] text-gray-500">
          結果を記録する人
          <select className={`${inputClass} w-40`} value={testerId} onChange={(e) => setTesterId(e.target.value)}>
            <option value="">指定しない</option>
            {members.filter((m) => !m.archivedAt).map((m) => (
              <option key={m.id} value={m.id}>{getMemberFullName(m)}</option>
            ))}
          </select>
        </label>
      )}
      {cases.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-0 flex-1">{c.title}</span>
          {rounds.slice(0, -1).map((s) => (
            <span key={s.id} className="text-gray-400">
              {s.round}回目 {resultIn(s, c.id) ? RESULT_LABEL[resultIn(s, c.id)!] : "未実施"}
            </span>
          ))}
          {latest && (
            <select
              aria-label={`${c.title} の結果`}
              className={`${inputClass} w-24`}
              disabled={!!deliverable.acceptedOn}
              value={resultIn(latest, c.id) ?? ""}
              onChange={(e) => {
                if (!e.target.value) return;
                setTestResult({
                  submissionId: latest.id,
                  testCaseId: c.id,
                  result: e.target.value as TestResult["result"],
                  testedOn: today,
                  memberId: testerId || undefined,
                });
              }}
            >
              <option value="">未実施</option>
              {Object.entries(RESULT_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          )}
          {!deliverable.acceptedOn && <RemoveButton label={c.title} onClick={() => removeTestCase(c.id)} />}
        </div>
      ))}
      <EntryForm
        submitLabel="項目を追加"
        onSubmit={(v) => {
          if (!v.text("title")) return { ok: false, message: "項目の内容を入力してください" };
          addTestCase(deliverable.id, v.text("title"));
          return { ok: true, value: undefined };
        }}
      >
        <Field label="試験の項目" name="title" />
      </EntryForm>
    </Card>
  );
}

export function DeliverableDetail({ deliverable, today }: { deliverable: Deliverable; today: string }) {
  const data = usePlannerStore();
  const { tasks, submissions, settings, updateTask, setProgress } = data;
  const [error, setError] = useState("");
  const task = tasks.find((t) => t.id === deliverable.taskId);
  const order = data.purchaseOrders.find((o) => o.id === deliverable.purchaseOrderId);
  if (!task || !order) return null;

  const rounds = roundsOf(submissions, deliverable.id);
  const state = getAcceptanceState(deliverable, submissions);
  const due = getOrderDue(order, data.changeOrders);
  const days = getAcceptanceDays(due, rounds, settings, today);
  const testTask = tasks.find((t) => t.id === deliverable.testTaskId);
  const run = (result: Result<unknown>) => setError(result.ok ? "" : result.message);

  return (
    <div className="space-y-2 border-t p-2">
      <p className="text-xs text-gray-600">
        納品の遅れ {days.lateDays ?? "−"}日 ・ 試験の日数 {days.testDays}日 ・ 手直しの日数 {days.reworkDays}日 ・
        差し戻し {days.rejectedCount}回
      </p>
      <EntryForm
        keep
        submitLabel="進捗と予定を保存"
        onSubmit={(v) => {
          const pct = v.number("progress");
          if (pct !== undefined && !(Number.isInteger(pct) && pct >= 0 && pct <= 100)) {
            return { ok: false, message: "進捗率は0〜100の整数で入力してください" };
          }
          const startDate = v.text("startDate");
          const deadline = v.text("deadline");
          if (!startDate || !deadline || startDate > deadline) {
            return { ok: false, message: "開始日と期限を正しく入力してください" };
          }
          updateTask(task.id, { startDate, deadline });
          setProgress(task.id, pct);
          return { ok: true, value: undefined };
        }}
      >
        <Field label="進捗率（協力会社の報告）" name="progress" type="number" defaultValue={task.progressPct} />
        <Field label="開始日" name="startDate" type="date" defaultValue={task.startDate} />
        <Field label="期限" name="deadline" type="date" defaultValue={task.deadline} />
      </EntryForm>
      {task.deadline !== due && !deliverable.acceptedOn && (
        <p className="text-xs text-amber-700">
          発注の納期（{due}）と期限が違います
          <Button size="xs" variant="outline" className="ml-2" onClick={() => updateTask(task.id, { deadline: due })}>
            納期に合わせる
          </Button>
        </p>
      )}

      {rounds.map((s, i) => (
        <Round key={s.id} submission={s} today={today} latest={i === rounds.length - 1 && !deliverable.acceptedOn} />
      ))}
      {(state === "working" || state === "rejected") && (
        <EntryForm submitLabel="納品を登録" onSubmit={(v) => data.addSubmission(deliverable.id, v.text("receivedOn"))}>
          <Field label="受領日" name="receivedOn" type="date" defaultValue={today} />
        </EntryForm>
      )}
      {state === "passed" && (
        <EntryForm submitLabel="検収する" onSubmit={(v) => data.acceptDeliverable(deliverable.id, v.text("acceptedOn"))}>
          <Field label="検収日" name="acceptedOn" type="date" defaultValue={today} />
        </EntryForm>
      )}
      {deliverable.acceptedOn && <p className="text-xs text-green-700">検収日 {deliverable.acceptedOn}</p>}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {testTask ? (
          <span className="text-gray-600">試験のタスク「{testTask.title}」（タスク管理の画面で見積と担当者を入力して配置します）</span>
        ) : (
          <Button size="sm" variant="outline" onClick={() => run(data.createTestTask(deliverable.id))}>
            試験のタスクを作る
          </Button>
        )}
        {order.status === "draft" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (confirm(`成果物「${task.title}」を削除しますか？`)) run(data.removeDeliverable(deliverable.id));
            }}
          >
            成果物を削除
          </Button>
        )}
        {error && <span role="alert" className="text-red-600">{error}</span>}
      </div>

      <TestCases deliverable={deliverable} rounds={rounds} today={today} />
      <Card title="不具合">
        <DefectTable deliverableIds={[deliverable.id]} today={today} canAdd={rounds.length > 0} />
      </Card>
      <Card title="日程の前後関係">
        <DependencyEditor task={task} />
      </Card>
    </div>
  );
}
