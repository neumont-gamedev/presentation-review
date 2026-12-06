import { useEffect, useState } from 'react';
import { navigate } from '../../App';
import { Loading } from '../../components/Loading';
import { useClasses, useMyTemplates, useStudents } from '../../data/live';
import { photoUrls } from '../../data/photos';
import { createSession, RETENTION_DAYS } from '../../data/store';
import { LIMITS, textError } from '../../data/validation';
import { TEMPLATES, toRubric } from '../../data/rubric';
import type { Me } from './InstructorApp';
import { RubricPicker, templateOptions } from './RubricPicker';
import { Crumbs, errorMessage } from './shared';

/** #/instructor/new[/<classId>]: create a draft session for a class and choose its presenters. */
export function NewSessionPage({ me, classId: initialClass }: { me: Me; classId?: string }) {
    const classes = useClasses(me.uid);
    const [classId, setClassId] = useState(initialClass ?? '');
    const students = useStudents(classId || null);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [templateId, setTemplateId] = useState(TEMPLATES[0].templateId);
    const myTemplates = useMyTemplates(me.uid);
    const [selected, setSelected] = useState<Set<string> | null>(null);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Everyone presents by default (CLAUDE.md Decisions); reset when the class changes.
    useEffect(() => {
        setSelected(students ? new Set(students.map((s) => s.id)) : null);
    }, [students]);

    useEffect(() => {
        if (!classId && classes?.length === 1) setClassId(classes[0].id);
    }, [classes, classId]);

    if (classes === undefined) return <Loading />;
    if (classes.length === 0) {
        return (
            <div className="card stack">
                <h1>New session</h1>
                <p>
                    Presenters come from a class roster. <a href="#/instructor/classes">Import a class</a> first.
                </p>
            </div>
        );
    }

    const titleError = textError(title, 'sessionTitle', 'Title');
    const descriptionError = textError(description, 'sessionDescription', 'Description');
    const chosen = students?.filter((s) => selected?.has(s.id)) ?? [];

    const create = async (e: React.FormEvent) => {
        e.preventDefault();
        setTouched(true);
        if (titleError || descriptionError || !classId) return;
        setBusy(true);
        setError(null);
        try {
            const urls = await photoUrls(chosen.map((s) => s.photoPath));
            const id = await createSession(
                me.uid,
                classId,
                { title, description },
                chosen.map((s) => ({
                    studentId: s.id,
                    displayName: `${s.firstName} ${s.lastName}`.trim().slice(0, LIMITS.presenterName.max),
                    photoUrl: s.photoPath ? (urls.get(s.photoPath) ?? null) : null,
                })),
                toRubric(templateOptions(myTemplates).find((t) => t.templateId === templateId) ?? TEMPLATES[0])
            );
            navigate(`/instructor/session/${id}`);
        } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    };

    const toggle = (id: string) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    return (
        <>
            <Crumbs items={[{ href: '#/instructor', label: 'Sessions' }, { label: 'New session' }]} />
            <h1 className="console__title">New session</h1>
            <form className="stack" onSubmit={create} noValidate>
                <section className="card stack">
                    <div className="field">
                        <label htmlFor="class">Class</label>
                        <select id="class" className="select" value={classId} onChange={(e) => setClassId(e.target.value)}>
                            <option value="">Choose a class</option>
                            {classes.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="field">
                        <label htmlFor="title">Title</label>
                        <input
                            id="title"
                            className="input"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="e.g. Week 6 project demos"
                            aria-invalid={(touched && !!titleError) || undefined}
                            aria-describedby={touched && titleError ? 'title-error' : undefined}
                        />
                        {touched && titleError && (
                            <p className="console__error small" id="title-error">
                                {titleError}
                            </p>
                        )}
                    </div>
                    <div className="field">
                        <label htmlFor="description">Description (optional)</label>
                        <p className="field__hint">Shown to reviewers when they join. Up to {LIMITS.sessionDescription.max} characters.</p>
                        <textarea
                            id="description"
                            className="textarea"
                            rows={3}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            aria-invalid={!!descriptionError || undefined}
                        />
                        {descriptionError && <p className="console__error small">{descriptionError}</p>}
                    </div>
                    <RubricPicker value={templateId} onChange={setTemplateId} mine={myTemplates} />
                    <p className="console__muted small">
                        You can change the questions until the first review arrives. The session starts as a draft. Reviews and links are deleted {RETENTION_DAYS} days after creation.
                    </p>
                </section>

                {classId && (
                    <section className="card stack">
                        <div className="spread">
                            <h2>
                                Presenters ({chosen.length}
                                {students ? ` of ${students.length}` : ''})
                            </h2>
                            {students && students.length > 0 && (
                                <div className="row">
                                    <button type="button" className="link-button" onClick={() => setSelected(new Set(students.map((s) => s.id)))}>
                                        Select all
                                    </button>
                                    <button type="button" className="link-button" onClick={() => setSelected(new Set())}>
                                        Select none
                                    </button>
                                </div>
                            )}
                        </div>
                        <p className="console__muted small">You can reorder presenters and add project titles next.</p>
                        {students === undefined ? (
                            <Loading />
                        ) : students.length === 0 ? (
                            <p className="muted">
                                This class has no students. <a href={`#/instructor/class/${classId}`}>Import its roster</a>.
                            </p>
                        ) : (
                            <ul className="check-list">
                                {students.map((s) => (
                                    <li key={s.id}>
                                        <label>
                                            <input type="checkbox" checked={!!selected?.has(s.id)} onChange={() => toggle(s.id)} />
                                            {s.firstName} {s.lastName}
                                        </label>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}

                {error && (
                    <p className="notice notice--danger" role="alert">
                        {error}
                    </p>
                )}
                <div>
                    <button className="btn" type="submit" disabled={busy || !classId}>
                        {busy ? 'Creating…' : 'Create draft session'}
                    </button>
                </div>
            </form>
        </>
    );
}
