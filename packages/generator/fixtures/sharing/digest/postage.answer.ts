import { postage } from "#extensions/ada/mail";

export default postage.answer({ price: ({ grams }) => ({ cents: grams * 2 }) });
