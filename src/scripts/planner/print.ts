import { $, toast } from './ui';

const CLASSES = ['p-m', 'p-d', 'blank'];

export function initPrint(): void {
	const dlg = $<HTMLDialogElement>('#pl-dlg-print');
	const err = $('#pl-print-err');
	$('#pl-print').addEventListener('click', () => {
		err.hidden = true;
		dlg.showModal();
	});
	$('#pl-print-cancel').addEventListener('click', () => dlg.close());
	$('#pl-print-go').addEventListener('click', () => {
		const matrix = $<HTMLInputElement>('#pl-pm').checked;
		const day = $<HTMLInputElement>('#pl-pd').checked;
		if (!matrix && !day) {
			err.hidden = false;
			return;
		}
		const blank = $<HTMLInputElement>('#pl-print-blank').checked;
		document.body.classList.toggle('p-m', matrix);
		document.body.classList.toggle('p-d', day);
		document.body.classList.toggle('blank', blank);
		dlg.close();
		setTimeout(() => {
			try {
				window.print();
			} catch {
				toast('Printing is blocked in this browser');
			}
		}, 50);
	});
	window.addEventListener('afterprint', () => document.body.classList.remove(...CLASSES));
}
