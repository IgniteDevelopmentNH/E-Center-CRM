import { ImagePlus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';

/**
 * One photo on a form: a preview of what will be saved, with Choose / Replace,
 * Remove, and Undo. Nothing is uploaded or deleted until the form is saved --
 * the parent applies the choice with applyImageChoice().
 */

export interface ImageChoice {
  /** A newly chosen file to upload on save. */
  file: File | null;
  /** Remove the current image on save (ignored when a new file is chosen). */
  remove: boolean;
}

export const NO_IMAGE_CHANGE: ImageChoice = { file: null, remove: false };

const ACCEPT = 'image/jpeg,image/png,image/webp';
const ACCEPTED = ACCEPT.split(',');

/**
 * Uploads or deletes according to the choice. Call after the record itself is
 * saved. Returns whatever the upload/delete returned, or null for no change.
 */
export async function applyImageChoice<T>(
  choice: ImageChoice,
  hadImage: boolean,
  actions: { upload: (form: FormData) => Promise<T>; remove: () => Promise<T> },
): Promise<T | null> {
  if (choice.file) {
    const form = new FormData();
    form.set('file', choice.file);
    return actions.upload(form);
  }
  if (choice.remove && hadImage) return actions.remove();
  return null;
}

export function ImagePicker({
  label = 'Image',
  currentUrl,
  value,
  onChange,
  shape = 'wide',
  hint = 'JPEG, PNG or WebP, up to 5 MB.',
  error,
  disabled,
}: {
  label?: string;
  currentUrl: string | null | undefined;
  value: ImageChoice;
  onChange: (choice: ImageChoice) => void;
  /** wide = banner/cover; square = logo/avatar. */
  shape?: 'wide' | 'square';
  hint?: string;
  error?: string | null;
  disabled?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [typeError, setTypeError] = useState<string | null>(null);

  useEffect(() => {
    if (!value.file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(value.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value.file]);

  const shown = preview ?? (value.remove ? null : currentUrl ?? null);
  const removedExisting = !value.file && value.remove && !!currentUrl;

  function pick(file: File | undefined | null) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setTypeError('Choose a JPEG, PNG or WebP image.');
      return;
    }
    setTypeError(null);
    onChange({ file, remove: false });
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!disabled) pick(event.dataTransfer.files?.[0]);
  }

  function remove() {
    if (inputRef.current) inputRef.current.value = '';
    // Clearing a just-chosen file goes back to the saved image; otherwise mark the saved one for removal.
    onChange(value.file ? { file: null, remove: false } : { file: null, remove: true });
  }

  const frame = shape === 'square' ? 'h-28 w-28' : 'aspect-[16/7] w-full';

  return (
    <div>
      <p className="label">{label}</p>
      <div className={`flex gap-4 ${shape === 'square' ? 'items-center' : 'flex-col'}`}>
        <div
          className={`relative ${frame} shrink-0 overflow-hidden rounded-2xl border-2 transition ${
            dragging ? 'border-teal bg-teal-50' : shown ? 'border-transparent' : 'border-dashed border-slate-300 bg-slate-50'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          {shown ? (
            <img src={shown} alt="" className="h-full w-full object-cover" />
          ) : (
            <label
              htmlFor={inputId}
              className={`flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center text-slate-500 ${disabled ? '' : 'cursor-pointer hover:text-teal-700'}`}
            >
              <ImagePlus className="h-7 w-7" aria-hidden="true" />
              <span className="text-xs font-semibold">{removedExisting ? 'Image will be removed' : shape === 'square' ? 'Add' : 'Drop an image here or click to choose'}</span>
            </label>
          )}
          {value.file && (
            <span className="absolute left-2 top-2 rounded-full bg-navy-900/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
              New, saves with the form
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={inputId} className={`btn-ghost min-h-[40px] cursor-pointer ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            {shown ? 'Replace' : 'Choose image'}
          </label>
          {shown && !disabled && (
            <button type="button" className="btn min-h-[40px] border border-red-200 bg-white text-urgent hover:bg-red-50" onClick={remove}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove
            </button>
          )}
          {removedExisting && !disabled && (
            <button type="button" className="btn-quiet" onClick={() => onChange(NO_IMAGE_CHANGE)}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Undo
            </button>
          )}
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            disabled={disabled}
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>
      </div>
      {removedExisting && <p className="mt-1.5 text-xs font-semibold text-amber-700">The current image will be removed when you save.</p>}
      {!removedExisting && hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
      {(typeError || error) && <p className="mt-1 text-xs font-semibold text-urgent" role="alert">{typeError ?? error}</p>}
    </div>
  );
}
