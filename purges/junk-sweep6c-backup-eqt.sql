\copy (select row_to_json(e) from equipment_templates e where e.slug ~ '(plain_robe_eq|rolling_pin_buy|traveler_boots_eq)[0-9]{16,}') to '/tmp/sweep6b-eqt.json'
select 'eq_templates_backed_up', count(*) from equipment_templates where slug ~ '(plain_robe_eq|rolling_pin_buy|traveler_boots_eq)[0-9]{16,}';
