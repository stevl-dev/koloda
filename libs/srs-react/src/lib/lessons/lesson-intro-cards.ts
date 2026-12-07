import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

type IntroCardMessages = {
  front: MessageDescriptor;
  back: MessageDescriptor;
};

export const INTRO_CARDS: IntroCardMessages[] = [
  { front: msg`lesson.intro.cards.1.front`, back: msg`lesson.intro.cards.1.back` },
  { front: msg`lesson.intro.cards.2.front`, back: msg`lesson.intro.cards.2.back` },
  { front: msg`lesson.intro.cards.3.front`, back: msg`lesson.intro.cards.3.back` },
  { front: msg`lesson.intro.cards.4.front`, back: msg`lesson.intro.cards.4.back` },
  { front: msg`lesson.intro.cards.5.front`, back: msg`lesson.intro.cards.5.back` },
];
