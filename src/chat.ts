/**
 * The conversation for the prototype. Leo is made up.
 * One line: who (t - the other person, w - waxe), time, then text. The last message carries a link to his gift.
 */
export type Message = { mine: boolean; time: string; minute: number; day: string; text: string; link?: string };

const talk = (days: [string, string][]): Message[] => days.flatMap(([day, lines]) => lines.trim().split('\n').map((line) => {
  const [, who, time, rest] = /^(\S) (\d\d:\d\d) (.+)$/.exec(line.trim())!, [h, m] = time.split(':').map(Number), [text, link] = rest.split(' | ');
  return { mine: who === 'w', time, minute: h * 60 + m, day, text, link };
}));

export const CHAT = {
  name: 'Leo Winter', first: 'Leo', avatar: 'leo', status: 'online', messages: talk([
    ['Yesterday', `
      t 19:20 Hi! I found your profile through the gift channel
      t 19:21 You have a great collection
      w 19:40 Thanks! It took me almost a year`],
    ['Today', `
      t 14:02 Is the blue Toy Bear still with you?
      w 14:03 It is. Why?
      t 14:03 I've been looking for one for months. Would you swap it for a Neko Helmet?
      w 14:05 I would. But who sends first?
      t 14:06 Nobody. We do it together
      t 14:06 Press Swap whenever you're ready | t.me/nft/NekoHelmet-4812`]]),
};
