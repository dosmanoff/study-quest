/*
 * Business Quest — subtopics, IB command terms and markbands.
 * Used by the site (what each command term asks for, tips) and by the
 * marking job (marker/), which puts the rule for the command term into the
 * prompt. Everything here is public: no markscheme content.
 */
(function (root) {
  'use strict';
  const BQ = (root.BQ = root.BQ || {});

  const UNIT1 = [
    { id: '1.1', title: 'Introduction to business management' },
    { id: '1.2', title: 'Types of business entities' },
    { id: '1.3', title: 'Business objectives' },
    { id: '1.4', title: 'Stakeholders' },
    { id: '1.5', title: 'Growth and evolution' },
    { id: '1.6', title: 'Multinational companies' },
  ];

  /** All units of the 2024 guide, for picking past-paper questions by topic. */
  BQ.UNITS = [
    { id: '1', title: 'Introduction to business management', subs: UNIT1 },
    { id: '2', title: 'Human resource management', subs: [
      { id: '2.1', title: 'Introduction to human resource management' },
      { id: '2.2', title: 'Organizational structure' },
      { id: '2.3', title: 'Leadership and management' },
      { id: '2.4', title: 'Motivation and demotivation' },
      { id: '2.5', title: 'Organizational (corporate) culture', hl: true },
      { id: '2.6', title: 'Communication' },
      { id: '2.7', title: 'Industrial/employee relations', hl: true },
    ] },
    { id: '3', title: 'Finance and accounts', subs: [
      { id: '3.1', title: 'Introduction to finance' },
      { id: '3.2', title: 'Sources of finance' },
      { id: '3.3', title: 'Costs and revenues' },
      { id: '3.4', title: 'Final accounts' },
      { id: '3.5', title: 'Profitability and liquidity ratio analysis' },
      { id: '3.6', title: 'Debt/efficiency ratio analysis', hl: true },
      { id: '3.7', title: 'Cash flow' },
      { id: '3.8', title: 'Investment appraisal' },
      { id: '3.9', title: 'Budgets', hl: true },
    ] },
    { id: '4', title: 'Marketing', subs: [
      { id: '4.1', title: 'Introduction to marketing' },
      { id: '4.2', title: 'Marketing planning' },
      { id: '4.3', title: 'Sales forecasting', hl: true },
      { id: '4.4', title: 'Market research' },
      { id: '4.5', title: 'The seven Ps of the marketing mix' },
      { id: '4.6', title: 'International marketing', hl: true },
    ] },
    { id: '5', title: 'Operations management', subs: [
      { id: '5.1', title: 'Introduction to operations management' },
      { id: '5.2', title: 'Operations methods' },
      { id: '5.3', title: 'Lean management and quality management', hl: true },
      { id: '5.4', title: 'Location' },
      { id: '5.5', title: 'Break-even analysis' },
      { id: '5.6', title: 'Production planning', hl: true },
      { id: '5.7', title: 'Crisis management and contingency planning', hl: true },
      { id: '5.8', title: 'Research and development', hl: true },
      { id: '5.9', title: 'Management information systems', hl: true },
    ] },
    { id: 'T', title: 'Toolkit and whole-paper questions', subs: [
      { id: 'toolkit', title: 'Business management toolkit' },
      { id: 'other', title: 'Several units / conceptual' },
    ] },
  ];
  BQ.TOPICS = {};
  BQ.UNITS.forEach(function (u) { u.subs.forEach(function (s) { BQ.TOPICS[s.id] = { id: s.id, title: s.title, unit: u.id, hl: !!s.hl }; }); });
  /** Every subtopic of Units 1–5 (quick checks, exam questions, progress tables). */
  BQ.SUBS = [];
  BQ.UNITS.forEach(function (u) { if (u.id !== 'T') u.subs.forEach(function (s) { BQ.SUBS.push(BQ.TOPICS[s.id]); }); });
  /** "2.1", "2.1 Introduction…", "Unit 2.1" -> "2.1"; toolkit tools -> "toolkit"; anything else -> "other". */
  BQ.topicId = function (t) {
    const s = String(t || '');
    if (/^\s*toolkit/i.test(s)) return 'toolkit';
    if (/^\s*(synoptic|conceptual)/i.test(s)) return 'other';
    const m = /\b([1-5])\.([1-9])\b/.exec(s);
    if (m && BQ.TOPICS[m[1] + '.' + m[2]]) return m[1] + '.' + m[2];
    if (/toolkit|decision tree|swot|stepladder|force field|ansoff|steeple|gantt|critical path|porter|fishbone|boston|bcg|business plan|descriptive statistics|circular business|simple linear/i.test(s)) return 'toolkit';
    return 'other';
  };

  /*
   * what: the IB definition of the command term (what the question demands)
   * tip:  how to answer, shown to the student before writing
   * rule: how the examiner applies it; goes into the marking prompt
   */
  BQ.CT = {
    Define: {
      ao: 1, what: 'Give the precise meaning of a word, phrase, concept or physical quantity.',
      tip: 'One or two precise sentences with both key elements (e.g. economies of scale: output grows AND average cost falls). An example is not a definition.',
      rule: 'A precise, technically correct meaning is required: [1] for a partial definition, full marks only when both key elements are there. Vague everyday wording earns at most half the marks. An example on its own earns nothing, and so does a circular definition that repeats the term. No application is needed.',
    },
    State: {
      ao: 1, what: 'Give a specific name, value or other brief answer without explanation or calculation.',
      tip: 'Short and exact: one line per point, no explanation. Make sure your two points are two different ideas.',
      rule: 'Brief, specific answers: [1] per valid point; no explanation or application is needed or rewarded. Two points that are really the same idea (e.g. limited liability and separate legal entity) earn [1] only. A point of the wrong kind (a feature where an advantage was asked, the franchisee’s view where the franchisor’s was asked) earns nothing.',
    },
    Outline: {
      ao: 1, what: 'Give a brief account or summary.',
      tip: 'Each point needs a short development (a sentence), not just one word.',
      rule: 'Each point must be briefly developed. Single words or a bare list earn at most half the marks for that point.',
    },
    Describe: {
      ao: 1, what: 'Give a detailed account.',
      tip: 'Go through each part or stage in detail.',
      rule: 'A detailed account of each part is required; a list of headings earns at most half.',
    },
    Classify: {
      ao: 1, what: 'Arrange or order by class or category.',
      tip: 'Put each item in the right category; say which category clearly.',
      rule: 'Each item must be placed in the correct category; one mark per correct placement unless the markscheme says otherwise.',
    },
    Identify: {
      ao: 4, what: 'Provide an answer from a number of possibilities.',
      tip: 'Pick the right answer for each part. Add a reason only if the question asks for one.',
      rule: 'Each part must give the correct option; explanation is not required beyond what the question asks.',
    },
    Distinguish: {
      ao: 2, what: 'Make clear the differences between two or more concepts or items.',
      tip: 'Say how they DIFFER, using “whereas” or “in contrast”. Two separate definitions are not enough.',
      rule: 'The difference must be made explicit with a direct contrast between the items. Two separate definitions with no explicit comparison earn AT MOST HALF the marks. Give examples if the question asks for them.',
    },
    Explain: {
      ao: 2, what: 'Give a detailed account including reasons or causes.',
      tip: 'Use chains of reasoning: “because… so… which means…”. If there is a case, use its facts and figures in every point.',
      rule: 'Each point needs a cause and a consequence (a chain of reasoning: because… so… which means…). A bare list of points without reasons earns AT MOST HALF the marks. When the question gives a case, full marks for a point need application to it: on a 2-mark question [2] cannot be awarded without application, and copying words from the case or naming the business is not application.',
    },
    Analyse: {
      ao: 3, what: 'Break down in order to bring out the essential elements or structure.',
      tip: 'Break the issue into parts, show cause and effect, and use the case.',
      rule: 'The answer must break the issue into parts, show cause-and-effect links and apply them to the case. Description without analysis earns at most half.',
    },
    Discuss: {
      ao: 3, what: 'Offer a considered and balanced review that includes a range of arguments, factors or hypotheses. Opinions or conclusions should be presented clearly and supported by appropriate evidence.',
      tip: 'Arguments for AND against, applied to the case, then a conclusion that answers the question.',
      rule: 'A balanced review is required: arguments on both sides, applied to the context, ending in a supported conclusion. On a 10-mark question a one-sided answer (no counter-argument) cannot score above 5–6, and an answer with no conclusion cannot score above 7–8. On shorter questions scale these caps: one-sided at most 60% of the marks, no conclusion at most 80%.',
    },
    Evaluate: {
      ao: 3, what: 'Make an appraisal by weighing up the strengths and limitations.',
      tip: 'Weigh the positives against the negatives, then give a judgement.',
      rule: 'Strengths AND limitations must be weighed against each other, leading to a supported judgement. On a 10-mark question a one-sided answer cannot score above 5–6, and an answer with no judgement cannot score above 7–8. On shorter questions scale these caps: one-sided at most 60% of the marks, no judgement at most 80%.',
    },
    Recommend: {
      ao: 3, what: 'Present an advisable course of action with appropriate supporting evidence, reason or argument.',
      tip: 'Choose one clear option and justify it with reasons from the case.',
      rule: 'A clear recommendation must be made and justified with reasons linked to the case. Without a clear recommendation, at most half the marks.',
    },
    Calculate: {
      ao: 4, what: 'Obtain a numerical answer showing the relevant stages in the working.',
      tip: 'Show every step and the units ($). A wrong final number can still get method marks.',
      rule: 'Check every figure. Award method marks for correct working even when the final answer is wrong (own-figure rule: follow through a wrong figure correctly used later). Say exactly which step went wrong. A correct final answer with no working may lose method marks if the markscheme asks for working.',
    },
    Comment: {
      ao: 2, what: 'Give a judgment based on a given statement or result of a calculation.',
      tip: 'Say what the figure or statement means for this business, with a reason, then give your judgment.',
      rule: 'A judgment is needed, supported by a reason that uses the given figure or statement. Restating the figure without interpreting it earns little.',
    },
    Suggest: {
      ao: 2, what: 'Propose a solution, hypothesis or other possible answer.',
      tip: 'Give a realistic proposal for this business and say briefly why it would work.',
      rule: 'Credit plausible proposals that fit the case, each supported by a brief reason.',
    },
    Examine: {
      ao: 3, what: 'Consider an argument or concept in a way that uncovers the assumptions and interrelationships of the issue.',
      tip: 'Look at it from more than one side, use the case, and finish with a judgement.',
      rule: 'Treat like a balanced analysis: arguments on more than one side, applied to the case, with a supported judgement for the top band.',
    },
    Justify: {
      ao: 3, what: 'Give valid reasons or evidence to support an answer or conclusion.',
      tip: 'State your answer, then back it with reasons and evidence from the case.',
      rule: 'Marks go to valid, case-based reasons that support the answer given.',
    },
    Complete: {
      ao: 4, what: 'Add missing information or data to a table, diagram or account.',
      tip: 'Fill in each missing figure or label; write them one per line, e.g. "Gross profit = $40 000".',
      rule: 'Check each missing item; award the marks per correct item as the markscheme says. Own-figure rule applies.',
    },
    Determine: {
      ao: 4, what: 'Obtain the only possible answer.',
      tip: 'Give the answer with the working that leads to it.',
      rule: 'Check the answer and the working; method marks as for Calculate.',
    },
    Prepare: {
      ao: 4, what: 'Put information in the required format (for example a statement of profit or loss, a cash-flow forecast).',
      tip: 'Use the standard layout with headings and every line labelled.',
      rule: 'Check the layout and each figure as the markscheme says; own-figure rule applies.',
    },
    Construct: {
      ao: 4, what: 'Display information in a diagrammatic or logical form.',
      tip: 'A chart or diagram: draw it on paper with a title, labelled axes and lines, to scale, and add a photo. A table or statement: lay it out with headings, every line labelled.',
      rule: 'The information must be presented in a clear, logical structure with each element correctly placed and labelled.',
    },
  };

  /** IB markbands for 10-mark questions (Discuss, Evaluate, Recommend...). */
  BQ.MARKBANDS = [
    { band: '0', text: 'The work does not reach a standard described by the descriptors below.' },
    { band: '1–2', text: 'Little understanding of the demands of the question. Few business terms, little or no application to the case, mostly descriptive or irrelevant.' },
    { band: '3–4', text: 'Some understanding of the question. Some relevant knowledge and terms, partly accurate. Superficial use of the case (often only the name of the business). Arguments are not substantiated, or only one side is given.' },
    { band: '5–6', text: 'Understanding of most of the question. Relevant knowledge and terms, mostly accurate. Some use of the case beyond names. Arguments are substantiated but mostly one-sided.' },
    { band: '7–8', text: 'Good understanding. Relevant knowledge and terms used accurately, the case and its figures used throughout. Balanced, substantiated arguments, but the conclusion is only partly supported or the limits of the information are not explained.' },
    { band: '9–10', text: 'Good understanding of all of the question. Accurate knowledge, the case and its figures integrated throughout, balanced and well-substantiated arguments, a clear conclusion, AND an explanation of the limitations of the information in the case.' },
  ];

  /** Named cases in the bank plus typical case wording. */
  const CASE_RE = /Thomas Cook|Marta|Lucía|Pétalo|Kumo|airline|United Airlines|GreenRide|VoltCell|Lumen|[A-Z][a-z]+ ?(Ltd|plc|Inc|Cook|Airlines)\b|ride-hailing|bakery|café|supermarket|airport|restaurant|logistics|furniture|non-profit|soft-drink|clothing shop|juice producer|street stall/i;

  /** Plain text of a question, with tables as "a | b | c" rows. */
  BQ.questionText = function (q) {
    return q.q.map(function (l) {
      if (l.indexOf('<table') !== 0) return l;
      return l.replace(/<\/(td|th)>\s*<(td|th)[^>]*>/gi, ' | ')
        .replace(/<\/tr>/gi, '\n').replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
        .split('\n').map(function (s) { return s.trim(); }).filter(Boolean).join('\n');
    }).join('\n');
  };

  /** Does the question give a case / context the answer must use? */
  BQ.hasCase = function (q) { return typeof q.case === 'boolean' ? q.case : CASE_RE.test(BQ.questionText(q)); };

  BQ.ct = function (name) { return BQ.CT[name] || BQ.CT.Explain; };
})(typeof window !== 'undefined' ? window : globalThis);
