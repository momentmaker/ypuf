import { type ReactNode, useId } from 'react';
import { HOUSE_STYLES, type House, SIDINGS, TREES } from '../../shared/house.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import {
  DOOR_PAINTS,
  type Paint,
  ROOF_PAINTS,
  SIDING_NAMES,
  STYLE_NAMES,
  TREE_NAMES,
  WALL_PAINTS,
} from '../street/paint.ts';
import { PhotoMatch } from './PhotoMatch.tsx';
import './house-picker.css';
import { t } from '../../shared/translate.ts';

interface HousePickerProps {
  house: House;
  onChange: (house: House) => void;
}

export function HousePicker({ house, onChange }: HousePickerProps) {
  const change = (part: Partial<House>) => onChange({ ...house, ...part });
  return (
    <div className="house-picker">
      <fieldset>
        <legend>{t`Which one looks most like it?`}</legend>
        <div className="styles">
          {HOUSE_STYLES.map((style) => (
            <Choice
              key={style}
              group="style"
              isChosen={house.style === style}
              onChoose={() => change({ style })}
            >
              <HouseOnLot house={{ ...house, style, trees: 'none' }} className="thumbnail" />
              <span>{STYLE_NAMES[style]}</span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <PhotoMatch house={house} onChange={change} />
      <fieldset>
        <legend>{t`Made of`}</legend>
        <div className="trees">
          {SIDINGS.map((siding) => (
            <Choice
              key={siding}
              group="siding"
              isChosen={(house.siding ?? 'boards') === siding}
              onChoose={() => change({ siding })}
            >
              <span>{SIDING_NAMES[siding]}</span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <PaintPicker
        label={t`Walls`}
        paints={WALL_PAINTS}
        color={house.walls}
        onPick={(walls) => change({ walls })}
      />
      <PaintPicker
        label={t`Roof`}
        paints={ROOF_PAINTS}
        color={house.roof}
        onPick={(roof) => change({ roof })}
      />
      <PaintPicker
        label={t`Door`}
        paints={DOOR_PAINTS}
        color={house.door}
        onPick={(door) => change({ door })}
      />
      <fieldset>
        <legend>{t`Trees`}</legend>
        <div className="trees">
          {TREES.map((trees) => (
            <Choice
              key={trees}
              group="trees"
              isChosen={house.trees === trees}
              onChoose={() => change({ trees })}
            >
              <span>{TREE_NAMES[trees]}</span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input
          type="checkbox"
          checked={house.hasFence ?? false}
          onChange={(event) => change({ hasFence: event.target.checked })}
        />
        {t`A picket fence`}
      </label>
    </div>
  );
}

interface ChoiceProps {
  group: string;
  isChosen: boolean;
  onChoose: () => void;
  className?: string;
  children: ReactNode;
}

function Choice({ group, isChosen, onChoose, className = '', children }: ChoiceProps) {
  return (
    <label className={`choice ${className}`}>
      <input type="radio" className="unseen" name={group} checked={isChosen} onChange={onChoose} />
      {children}
    </label>
  );
}

interface PaintPickerProps {
  label: string;
  paints: Paint[];
  color: string;
  onPick: (color: string) => void;
}

function PaintPicker({ label, paints, color, onPick }: PaintPickerProps) {
  const id = useId();
  const isCustom = !paints.some((paint) => paint.color === color);
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="paints-row">
        {paints.map((paint) => (
          <Choice
            key={paint.color}
            group={label}
            className="swatch"
            isChosen={paint.color === color}
            onChoose={() => onPick(paint.color)}
          >
            <span className="dab" style={{ background: paint.color }} title={paint.name} />
            <span className="unseen">{paint.name}</span>
          </Choice>
        ))}
        <span className={`exact ${isCustom ? 'chosen' : ''}`}>
          <input id={id} type="color" value={color} onChange={(event) => onPick(event.target.value)} />
          <label htmlFor={id}>{t`Exact color`}</label>
        </span>
      </div>
    </fieldset>
  );
}
