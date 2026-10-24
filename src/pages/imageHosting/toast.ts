import { toast } from 'sonner'

export function imageToast(text: string, duration = 1500) {
	toast(text, {
		duration,
		style: {
			width: '640px',
			position: 'fixed',
			left: 20,
			bottom: 20,
		},
	})
}
