import { useEffect, useRef } from 'react';

interface RulesDialogProps {
  open: boolean;
  onClose: () => void;
}

export function RulesDialog({ open, onClose }: RulesDialogProps) {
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
    if (dialog) dialog.returnValue = '';
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog modal-dialog--wide"
      aria-labelledby="rules-title"
      onClose={handleClose}
    >
      <h1 id="rules-title" className="modal-title">
        Правила Choo (Шахматы + Го)
      </h1>
      <ul className="rules-list">
        <li>
          <strong>Нет обычных взятий:</strong> все фигуры ходят как в классических шахматах, но
          только на <strong>пустые</strong> клетки.
        </li>
        <li>
          <strong>Пешки:</strong> ходят на 1 или 2 клетки вперёд со старта, дальше по 1 вперёд. На
          последней линии превращаются.
        </li>
        <li>
          <strong>Дыхания (4 соседа):</strong> у каждой фигуры учитываются пустые ортогональные
          клетки (верх, низ, лево, право). Край доски дыханием не считается. Групп нет — каждая
          фигура дышит сама за себя.
        </li>
        <li>
          <strong>Удушение:</strong> фигура снимается с доски, если у неё <strong>0 дыханий</strong>{' '}
          и рядом стоит <strong>хотя бы 1 фигура соперника</strong>. Поэтому на старте свои фигуры
          друг друга не душат.
        </li>
        <li>
          <strong>Порядок снятия:</strong> сначала снимаются все задушенные фигуры соперника
          (освобождая клетки), и только потом проверяются свои.
        </li>
        <li>
          <strong>Самоубийство:</strong> обычную фигуру можно задушить. Короля —{' '}
          <strong>нельзя</strong> (ни пойти им в 0 дыханий с врагом рядом, ни закрыть ему последнее
          дыхание своей фигурой).
        </li>
        <li>
          <strong>Рокировка:</strong> работает по классике (король и ладья не ходили, между ними
          пусто), без проверки «битых полей». Правда, часто это ловушка для самого себя.
        </li>
        <li>
          <strong>Победа:</strong> задушить короля соперника! Если у соперника не осталось ходов —
          ничья (пат). Правила Ко нет.
        </li>
      </ul>
      <div className="rules-legend">
        <span className="legend-item">
          <span className="liberty-badge legend-sample">2</span> свободные дыхания
        </span>
        <span className="legend-item">
          <span className="liberty-badge liberty-badge--warn legend-sample">1</span> осталось 1
          дыхание
        </span>
        <span className="legend-item">
          <span className="liberty-badge liberty-badge--danger legend-sample">1</span> опасно (враг
          рядом)
        </span>
        <span className="legend-item">
          <span className="liberty-badge liberty-badge--safe-zero legend-sample">0</span> заперт
          своими
        </span>
        <span className="legend-item">
          <span className="legend-ring legend-ring--capture" aria-hidden="true" /> удушение врага
        </span>
        <span className="legend-item">
          <span className="legend-ring legend-ring--suicide" aria-hidden="true" /> жертва своей
          фигуры
        </span>
      </div>
      <form method="dialog" className="modal-footer">
        <button type="submit" value="ok" className="btn btn--primary" autoFocus>
          Понятно
        </button>
      </form>
    </dialog>
  );
}
