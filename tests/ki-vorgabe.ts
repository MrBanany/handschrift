// Real answers of ChatGPT without login (2027-01-02) to src/prompt.ts, invented homework. Used by ki-vorgabe-echt.test.ts.
/** Answer in a code block, as asked for since then: every formula arrives. */
export const PHYSIK_CODEBLOCK = String.raw`~~~text
Beschleunigung:

$a = \frac{v - v_0}{t}$

$a = \frac{0 - 20\,\text{m/s}}{5\,\text{s}}$

$\underline{\underline{a = -4\,\text{m/s}^2}}$

Bremskraft:

$F = m \cdot a$

$F = 1200\,\text{kg} \cdot (-4\,\text{m/s}^2)$

$\underline{\underline{F = -4800\,\text{N}}}$

Bremsweg:

$s = \frac{v_0 + v}{2} \cdot t$

$s = \frac{20 + 0}{2} \cdot 5$

$\underline{\underline{s = 50\,\text{m}}}$
~~~`.replace(/~~~/g, '```');
/** The same chat without a code block: the page itself had already lost everything in nested braces. The graph line stays whole. */
export const KURVE_OHNE_CODEBLOCK = String.raw`3)

$f(x) = x^3 - 3x^2$

Nullstellen:

$x^2(x - 3) = 0$

$\underline}$

Graph:

[[plot: x^3 - 3x^2, -1..4]]`;
