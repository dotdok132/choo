import { useEffect, useRef } from 'react';
import type { Color, PromotionType } from '../engine';
import { ChessPiece } from './ChessPiece';

interface PromotionDialogProps {
  open: boolean;
  color: Color;
  onSelect: (piece: PromotionType) => void;
  onCancel: () => void;
}

const CHOICES: { type: PromotionType; label: string }[] = [
  { type: 'q', label: 'Ферзь' },
  { type: 'r', label: 'Ладья' },
  { type: 'b', label: 'Слон' },
  { type: 'n', label: 'Конь' },
];

export function PromotionDialog({ open, color, onSelect, onCancel }: PromotionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const value = dialog.returnValue as PromotionType | '';
    dialog.returnValue = '';
    if (value === 'q' || value === 'r' || value === 'b' || value === 'n') {
      onSelect(value);
    } else {
      onCancel();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby="promotion-title"
      onClose={handleClose}
    >
      <h1 id="promotion-title" className="modal-title">
        Превращение пешки
      </h1>
      <p className="modal-subtitle">Выберите фигуру:</p>
      <form method="dialog" className="promotion-grid">
        {CHOICES.map((choice, idx) => (
          <button
            key={choice.type}
            type="submit"
            value={choice.type}
            className="promotion-btn"
            autoFocus={idx === 0}
          >
            <ChessPiece color={color} type={choice.type} className="promotion-piece" />
            <span>{choice.label}</span>
          </button>
        ))}
      </form>
      <form method="dialog" className="modal-footer">
        <button type="submit" value="" className="btn btn--ghost">
          Отмена
        </button>
      </form>
    </dialog>
  );
}
