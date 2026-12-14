import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, FileSpreadsheet, Trash2, Upload, Smartphone } from 'lucide-react'
import { Button, Card, Chips, Field, Input, PageHeader, SectionTitle, Segmented, Toggle, toast } from '../components/ui'
import { saveSettings, useSettings, type Settings as S } from '../lib/settings'
import { WEEKDAYS_SHORT, fileSize, fmtDate, hijri, dayKey, num, today } from '../lib/dates'
import { downloadBackup, exportCSV, importBackup, requestPersist, storageInfo } from '../lib/backup'
import { notificationsSupported, requestNotifications, notify } from '../lib/notify'
import { isStandalone, promptInstall, useCanInstall } from '../lib/install'

const parseList = (v: string) => v.split(/[,،\s]+/).map((x) => parseInt(x.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))).filter((n) => n > 0)

export default function Settings() {
  const st = useSettings()
  const nav = useNavigate()
  const canInstall = useCanInstall()
  const [storage, setStorage] = useState<{ persisted: boolean; usage: number; quota: number } | null>(null)
  const [iv, setIv] = useState({ understand: '', memorize: '', practice: '' })
  const importRef = useRef<HTMLInputElement>(null)
  const set = (p: Partial<S>) => saveSettings(p)

  useEffect(() => { storageInfo().then(setStorage) }, [])
  useEffect(() => {
    setIv({ understand: st.intervals.understand.join('، '), memorize: st.intervals.memorize.join('، '), practice: st.intervals.practice.join('، ') })
  }, [st.intervals])
  useEffect(() => { if (location.hash === '#notify') document.getElementById('notify')?.scrollIntoView() }, [])

  const enableNotify = async (on: boolean) => {
    if (on) {
      if (!notificationsSupported()) return toast('المتصفح لا يدعم الإشعارات')
      const ok = await requestNotifications()
      if (!ok) return toast('لم يُسمح بالإشعارات من إعدادات المتصفح')
    }
    await set({ notify: { ...st.notify, enabled: on } })
    if (on) notify('تم تفعيل التنبيهات ✓', 'ستصلك تنبيهات المذاكرة والمراجعة.')
  }

  const doImport = async (f: File | undefined) => {
    if (!f) return
    if (!confirm('سيتم استبدال كل البيانات الحالية بمحتوى النسخة الاحتياطية. متابعة؟')) return
    try {
      await importBackup(f)
      toast('تمت الاستعادة بنجاح ✓')
      setTimeout(() => location.reload(), 800)
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <div>
      <PageHeader title="الإعدادات" />

      {(canInstall || !isStandalone()) && (
        <Card className="mb-2 flex items-center gap-3 !bg-brand-50 dark:!bg-brand-900/30">
          <Smartphone className="text-brand-700 dark:text-brand-300" />
          <div className="flex-1 text-sm">ثبّت التطبيق على هاتفك ليعمل كتطبيق مستقل ودون إنترنت{!canInstall && ' (من قائمة المتصفح ⋮ ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»)'}.</div>
          {canInstall && <Button size="sm" onClick={promptInstall}>تثبيت</Button>}
        </Card>
      )}

      <SectionTitle>المظهر</SectionTitle>
      <Card className="space-y-4">
        <div><div className="mb-1.5 text-sm font-medium">السمة</div><Segmented value={st.theme} onChange={(theme) => set({ theme })} options={[{ value: 'light', label: 'فاتح' }, { value: 'dark', label: 'داكن' }, { value: 'auto', label: 'تلقائي' }]} /></div>
        <div><div className="mb-1.5 text-sm font-medium">شكل الأرقام</div><Segmented value={st.numerals} onChange={(numerals) => set({ numerals })} options={[{ value: 'arab', label: '١٢٣' }, { value: 'latn', label: '123' }]} /></div>
        <div><div className="mb-1.5 text-sm font-medium">بداية الأسبوع</div><Chips options={[6, 0, 1].map((d) => ({ value: d, label: WEEKDAYS_SHORT[d] }))} value={st.weekStart} onChange={(weekStart) => set({ weekStart })} /></div>
        <Toggle checked={st.showHijri} onChange={(showHijri) => set({ showHijri })} label="إظهار التاريخ الهجري" hint={hijri(today())} />
        {st.showHijri && (
          <div className="flex items-center gap-2 text-sm">
            <span>تعديل اليوم الهجري:</span>
            {[-1, 0, 1].map((o) => <Button key={o} size="sm" variant={st.hijriOffset === o ? 'primary' : 'secondary'} onClick={() => set({ hijriOffset: o })}>{o > 0 ? '+١' : o < 0 ? '−١' : '٠'}</Button>)}
          </div>
        )}
      </Card>

      <SectionTitle>المذاكرة والالتزام</SectionTitle>
      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الهدف الأسبوعي (ساعات)"><Input type="number" min={1} value={st.weeklyGoalHours} onChange={(e) => set({ weeklyGoalHours: +e.target.value || 1 })} /></Field>
          <Field label="أقل مدة ليُحتسب اليوم (دقيقة)"><Input type="number" min={1} value={st.minMinutesForStreak} onChange={(e) => set({ minMinutesForStreak: +e.target.value || 1 })} /></Field>
        </div>
        <Field group label="أيام الراحة الأسبوعية" hint="لا تكسر سلسلة الالتزام إذا لم تذاكر فيها">
          <Chips multi options={[6, 0, 1, 2, 3, 4, 5].map((d) => ({ value: d, label: WEEKDAYS_SHORT[d] }))} value={st.restWeekdays} onChange={(d) => set({ restWeekdays: st.restWeekdays.includes(d) ? st.restWeekdays.filter((x) => x !== d) : [...st.restWeekdays, d] })} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="جولة التركيز"><Input type="number" min={5} value={st.focusMinutes} onChange={(e) => set({ focusMinutes: +e.target.value || 25 })} /></Field>
          <Field label="استراحة قصيرة"><Input type="number" min={1} value={st.shortBreak} onChange={(e) => set({ shortBreak: +e.target.value || 5 })} /></Field>
          <Field label="استراحة طويلة"><Input type="number" min={1} value={st.longBreak} onChange={(e) => set({ longBreak: +e.target.value || 15 })} /></Field>
        </div>
        <Toggle checked={st.sound} onChange={(sound) => set({ sound })} label="صوت عند انتهاء الجولة أو الاستراحة" />
      </Card>

      <SectionTitle>المراجعة المتباعدة</SectionTitle>
      <Card>
        <p className="mb-3 text-xs text-stone-500">فترات المراجعة (بالأيام) بعد إكمال الدرس، حسب نوعه. يمكن تخصيصها لكل مادة من بياناتها.</p>
        {([['understand', 'دروس الفهم'], ['memorize', 'دروس الحفظ'], ['practice', 'دروس التطبيق']] as const).map(([k, l]) => (
          <Field key={k} label={l}><Input value={iv[k]} onChange={(e) => setIv({ ...iv, [k]: e.target.value })} onBlur={() => { const v = parseList(iv[k]); if (v.length) set({ intervals: { ...st.intervals, [k]: v } }) }} /></Field>
        ))}
        <Field label="حد أقصى للمراجعات اليومية" hint="0 = بلا حد. المراجعات الزائدة تُرحَّل للأيام التالية."><Input type="number" min={0} value={st.reviewDailyLimit} onChange={(e) => set({ reviewDailyLimit: +e.target.value })} /></Field>
      </Card>

      <SectionTitle><span id="notify">التنبيهات</span></SectionTitle>
      <Card>
        <Toggle checked={st.notify.enabled} onChange={enableNotify} label="تفعيل التنبيهات" />
        {st.notify.enabled && (
          <div className="border-t border-stone-100 pt-1 dark:border-white/5">
            <Toggle checked={st.notify.start} onChange={(v) => set({ notify: { ...st.notify, start: v } })} label="موعد بداية المذاكرة" />
            <Toggle checked={st.notify.late} onChange={(v) => set({ notify: { ...st.notify, late: v } })} label="الجلسات المتأخرة" />
            <Toggle checked={st.notify.review} onChange={(v) => set({ notify: { ...st.notify, review: v } })} label="الدروس المستحقة للمراجعة" />
            <Toggle checked={st.notify.goal} onChange={(v) => set({ notify: { ...st.notify, goal: v } })} label="تحقيق الهدف الأسبوعي" />
          </div>
        )}
        <p className="mt-2 text-xs text-stone-500">تعمل التنبيهات والتطبيق مفتوح أو في الخلفية. عند إغلاقه تمامًا تظهر الجلسات الفائتة والمراجعات فور فتحه.</p>
      </Card>

      <SectionTitle>البيانات والنسخ الاحتياطي</SectionTitle>
      <Card className="space-y-3">
        {storage && (
          <div className="text-sm">
            <div>المساحة المستخدمة: <b>{fileSize(storage.usage)}</b>{storage.quota ? ` من ${fileSize(storage.quota)} متاحة` : ''}</div>
            <div className="mt-1 flex items-center gap-2">
              {storage.persisted ? <span className="text-emerald-700 dark:text-emerald-300">✓ التخزين دائم (لن يحذفه المتصفح تلقائيًا)</span> : (
                <>
                  <span className="text-amber-700 dark:text-amber-300">التخزين غير مثبّت بعد</span>
                  <Button size="sm" variant="secondary" onClick={async () => { const ok = await requestPersist(); setStorage(await storageInfo()); toast(ok ? 'تم تثبيت التخزين ✓' : 'ثبّت التطبيق على الشاشة الرئيسية ثم أعد المحاولة') }}>تثبيت</Button>
                </>
              )}
            </div>
          </div>
        )}
        <div className="text-sm text-stone-500">آخر نسخة احتياطية: {st.lastBackupAt ? fmtDate(dayKey(new Date(st.lastBackupAt)), { day: 'numeric', month: 'long', year: 'numeric' }) : 'لم تُؤخذ بعد'}</div>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={async () => { const ok = await downloadBackup(); if (ok) toast('تم تصدير النسخة الاحتياطية ✓') }}><Download size={18} /> نسخة احتياطية</Button>
          <Button variant="secondary" onClick={() => importRef.current?.click()}><Upload size={18} /> استعادة</Button>
        </div>
        <input ref={importRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = '' }} />
        <p className="text-xs text-stone-500">النسخة الاحتياطية ملف واحد (ZIP) يضم كل المواد والدروس والجلسات والملفات. احفظه في Google Drive أو انقله لجهاز آخر واستعده هناك.</p>
        <Button variant="ghost" className="w-full" onClick={exportCSV}><FileSpreadsheet size={18} /> تصدير الجلسات (Excel/CSV)</Button>
        <Toggle checked={st.compressImages} onChange={(compressImages) => set({ compressImages })} label="ضغط الصور عند رفعها" hint="يوفر المساحة مع الحفاظ على وضوح الصورة" />
        <Button variant="secondary" className="w-full" onClick={() => nav('/trash')}><Trash2 size={18} /> سلة المحذوفات</Button>
      </Card>
      <p className="my-6 text-center text-xs text-stone-400">مُخطِّط التعلّم · الإصدار {num(1)}.{num(0)} · كل بياناتك محفوظة على جهازك فقط</p>
    </div>
  )
}
