-- M4: plain-language Scenario Stress templates (phone test follow-up to RS-03).
-- Copy only: titles in sentence case, summaries and hypotheses in plain words. Safe to apply twice.
update app.scenario_stress_templates set
  title = 'Rates stay high for longer',
  summary = 'What happens to your names if interest rates stay high.',
  hypothesis = 'High rates hurt shares priced on far-off growth the most.'
where scenario_id = 'rates_higher_for_longer';

update app.scenario_stress_templates set
  title = 'Recession within 6 months',
  summary = 'What happens to your names if demand falls in a recession.',
  hypothesis = 'A slowdown cuts demand, which can hurt sales and margins.'
where scenario_id = 'recession_in_6m';

update app.scenario_stress_templates set
  title = 'Dollar rises 10%',
  summary = 'What happens to your names if the dollar gets 10% stronger.',
  hypothesis = 'A strong dollar shrinks what companies earn abroad.'
where scenario_id = 'usd_up_10';

update app.scenario_stress_templates set
  title = 'AI excitement fades',
  summary = 'What happens to your names if AI spending and hype drop fast.',
  hypothesis = 'AI-linked shares can fall fast when sales from AI disappoint.'
where scenario_id = 'ai_hype_burst';

update app.scenario_stress_templates set
  title = 'Oil jumps to $120',
  summary = 'What happens to your names if oil prices jump.',
  hypothesis = 'High energy costs squeeze margins and can cut demand.'
where scenario_id = 'oil_120_spike';
