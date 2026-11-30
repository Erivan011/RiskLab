"""Seeded demonstration purchase history. All business values are synthetic."""
import argparse
import calendar
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import random
import sqlite3
import tempfile

AS_OF = date(2026, 10, 28)
SEED = 202610
CATEGORIES = ['Sensores', 'Conectores', 'Placas', 'Instrumentação']
SUPPLIERS = ['Kanto', 'Nordwerk', 'Han River', 'Lumière', 'Pacific', 'Bristol', 'Torino', 'Alpine']
# Synthetic planning assumptions (BRL per currency unit), not market quotations.
FX = {'BRL':1.0,'USD':5.2,'EUR':6.0,'GBP':7.0,'CNY':0.75,'JPY':0.036,'CHF':6.4,'CAD':3.8,'AUD':3.45,'INR':0.064}
DRIFT = {'BRL':0,'USD':0.012,'EUR':0.004,'GBP':0.006,'CNY':-0.003,'JPY':-0.006,'CHF':0.005,'CAD':0.002,'AUD':-0.002,'INR':0.0015}
COUNTRIES = ['Japão','Alemanha','Coreia do Sul','França','Estados Unidos','Reino Unido','Itália','Suíça',
             'Brasil','China','Canadá','Austrália','Índia','México','Espanha','Países Baixos','Suécia','Singapura','Rússia','Chile']
SUPPLIERS += ['Aurora Brasil','Shenzhen Components','Maple Circuits','Southern Sensors','Bharat Parts','Monterrey Supply',
              'Iberia Controls','Delta Instruments','Nordic Devices','Straits Components','Volga Optics','Andes Parts']
SKU_COUNT = 40


def generate():
    rng = random.Random(SEED)
    rows = []
    for month in range(1, 11):
        for sku in range(SKU_COUNT):
            currency = list(FX)[sku % len(FX)]
            category = CATEGORIES[sku % 4]
            supplier = SUPPLIERS[sku % len(SUPPLIERS)]
            for batch in range(2):
                order = date(2026, month, 2+batch*12+sku%6)
                if order > AS_OF:
                    continue
                supplier_index = (sku + batch + month*3) % len(SUPPLIERS)
                supplier = SUPPLIERS[supplier_index]
                planned = round((24+sku*2)*(1+.18*month/10)*(1+.12*(month in [3,6,9])))
                # Documented mechanisms, not patterns learned from real businesses.
                volume_factor = 1+.08*(month>=7)+.12*(sku%4==2 and month>=6)
                quantity = max(1, round(planned*volume_factor*rng.uniform(.88,1.12)))
                budget_price = round((40+sku*3)/FX[currency], 4)
                actual_price = round(budget_price*(1+.045*(supplier_index==2)+.035*(month>=7)-.02*(supplier_index==5))*rng.uniform(.98,1.02), 4)
                budget_fx = FX[currency]
                invoice_fx = 1.0 if currency=='BRL' else round(budget_fx*(1+DRIFT[currency]*month+.025*(currency=='USD' and month>=8)), 6)
                promised = order+timedelta(days=10+sku%8)
                delay = max(-3, round(rng.gauss(-3+9*(supplier_index==2)+3*(month>=7), 4)))
                delivery = promised+timedelta(days=delay)
                delivered = delivery if delivery<=AS_OF else None
                due = order+timedelta(days=30+sku%3*15)
                paid = due+timedelta(days=max(0,round(rng.gauss(3+18*(supplier_index==2 and month>=7),5))))
                paid = paid if paid<=AS_OF else None
                rows.append(dict(id=f'PO26-{month:02}-{sku:02}-{batch}', sku=f'SKU-{sku:03}',
                    category=category,supplier=supplier,currency=currency,orderDate=order.isoformat(),
                    promisedDate=promised.isoformat(),deliveryDate=delivered.isoformat() if delivered else None,
                    dueDate=due.isoformat(),paidDate=paid.isoformat() if paid else None,
                    budgetQty=planned,actualQty=quantity,budgetPrice=budget_price,actualPrice=actual_price,
                    budgetFx=budget_fx,actualFx=invoice_fx,
                    budgetBrl=round(planned*budget_price*budget_fx,2),actualBrl=round(quantity*actual_price*invoice_fx,2),country=COUNTRIES[supplier_index]))
    return rows


FIELD_PAIRS = [
    ('id', 'id'),
    ('sku', 'sku'),
    ('category', 'category'),
    ('supplier', 'supplier'),
    ('currency', 'currency'),
    ('orderDate', 'order_date'),
    ('promisedDate', 'promised_date'),
    ('deliveryDate', 'delivery_date'),
    ('dueDate', 'due_date'),
    ('paidDate', 'paid_date'),
    ('budgetQty', 'budget_qty'),
    ('actualQty', 'actual_qty'),
    ('budgetPrice', 'budget_price'),
    ('actualPrice', 'actual_price'),
    ('budgetFx', 'budget_fx'),
    ('actualFx', 'actual_fx'),
    ('budgetBrl', 'budget_brl'),
    ('actualBrl', 'actual_brl'),
    ('country', 'country'),
]


def run(output, database):
    rows = generate()
    assert len({r['id'] for r in rows})==len(rows)
    assert all(r['budgetQty']>0 and r['actualQty']>0 and r['actualFx']>0 for r in rows)
    payload_hash = hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest()
    with closing(sqlite3.connect(database)) as db, db:
        db.executescript('''CREATE TABLE IF NOT EXISTS fact_purchase(id TEXT PRIMARY KEY, sku TEXT, category TEXT, supplier TEXT, currency TEXT,
         order_date TEXT, promised_date TEXT, delivery_date TEXT, due_date TEXT, paid_date TEXT,
         budget_qty INTEGER, actual_qty INTEGER, budget_price REAL, actual_price REAL, budget_fx REAL,
         actual_fx REAL, budget_brl REAL, actual_brl REAL);
        CREATE TABLE IF NOT EXISTS purchase_runs(id INTEGER PRIMARY KEY, executed_at TEXT, rows INTEGER, sha256 TEXT);
        ''')
        existing_columns={r[1] for r in db.execute('PRAGMA table_info(fact_purchase)')}
        if 'row_sha256' not in existing_columns:
            db.execute('ALTER TABLE fact_purchase ADD COLUMN row_sha256 TEXT')
        if 'country' not in existing_columns:
            db.execute('ALTER TABLE fact_purchase ADD COLUMN country TEXT')
        db.execute('CREATE INDEX IF NOT EXISTS idx_purchase_country_currency_order ON fact_purchase(country,currency,order_date)')
        db.execute('CREATE INDEX IF NOT EXISTS idx_purchase_supplier_currency_order ON fact_purchase(supplier,currency,order_date)')
        row_fields=[src for src,_ in FIELD_PAIRS]
        db_fields=[dst for _,dst in FIELD_PAIRS]+['row_sha256']
        changes_before=db.total_changes
        update_fields=','.join(f'{field}=excluded.{field}' for field in db_fields if field!='id')
        db.executemany('INSERT INTO fact_purchase ('+','.join(db_fields)+') VALUES('+','.join('?' for _ in db_fields)+') ON CONFLICT(id) DO UPDATE SET '+update_fields+' WHERE fact_purchase.row_sha256 IS NOT excluded.row_sha256',
          [tuple(r[k] for k in row_fields)+(hashlib.sha256(json.dumps(r,sort_keys=True).encode()).hexdigest(),) for r in rows])
        changed=db.total_changes-changes_before
        query_plan=[r[-1] for r in db.execute('EXPLAIN QUERY PLAN SELECT SUM(actual_brl) FROM fact_purchase WHERE supplier=? AND currency=? AND order_date>=?',('Han River','USD','2026-01-01'))]
        executed = datetime.now(timezone.utc).isoformat()
        db.execute('INSERT INTO purchase_runs VALUES(NULL,?,?,?)',(executed,len(rows),payload_hash))
        monthly=[dict(month=m,orders=n,budgetBrl=b,actualBrl=a) for m,n,b,a in db.execute('''
          SELECT substr(order_date,1,7),COUNT(*),ROUND(SUM(budget_brl),2),ROUND(SUM(actual_brl),2)
          FROM fact_purchase GROUP BY 1 ORDER BY 1''')]
        suppliers=[dict(supplier=s,orders=n,actualBrl=a) for s,n,a in db.execute('''
          SELECT supplier,COUNT(*),ROUND(SUM(actual_brl),2) FROM fact_purchase GROUP BY 1 ORDER BY 3 DESC''')]
    report = {'schemaVersion':2,'asOf':AS_OF.isoformat(),'sourceKind':'synthetic','seed':SEED,
      'disclosure':'Todos os pedidos, valores, preços, câmbio faturado, fornecedores, pagamentos e entregas desta área são sintéticos. Não são dados de uma empresa real nem cotações BCB.',
      'currencies':list(FX),'countries':COUNTRIES,'planningFxBrlPerUnit':FX,
      'generationRules':['40 SKUs, 20 fornecedores/países, 4 categorias e 10 moedas; duas remessas por mês de janeiro a outubro de 2026.',
       'País é atributo do fornecedor; moeda é atributo do pedido. Valores cambiais são premissas sintéticas, não cotações. BRL permanece 1:1.',
       'Volume aumenta a partir de julho; placas têm aumento adicional a partir de junho.',
       'Han River tem atraso médio simulado maior; variações são geradas com semente fixa.',
       'Entregas e pagamentos posteriores à data de corte são nulos e tratados como pendentes, nunca como pontuais.'],
      'run':{'executedAt':executed,'rows':len(rows),'sha256':payload_hash,'invalidRows':0,'duplicateIds':0,'changedRows':changed,'unchangedRows':len(rows)-changed,'queryPlan':query_plan,
       'budgetBrl':round(sum(r['budgetBrl'] for r in rows),2),'actualBrl':round(sum(r['actualBrl'] for r in rows),2)},
      'monthly':monthly,'suppliers':suppliers,'rows':rows}
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(json.dumps(report['run']))


def build_parser():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output',type=Path,default=Path('web/purchase-research.json'))
    p.add_argument('--database',type=Path,default=Path(tempfile.gettempdir())/'risklab-purchases.sqlite')
    return p


if __name__=='__main__':
    args=build_parser().parse_args();args.database.parent.mkdir(parents=True,exist_ok=True);run(args.output,args.database)
