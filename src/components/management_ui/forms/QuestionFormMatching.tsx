import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MatchingPair } from '@/lib/structured-question';

interface QuestionFormMatchingProps {
  pairs: MatchingPair[];
  onChange: (pairs: MatchingPair[]) => void;
}

export function QuestionFormMatching({ 
  pairs,
  onChange,
}: QuestionFormMatchingProps) {
  const updatePair = (index: number, field: 'left' | 'right', value: string) => {
    onChange(pairs.map((pair, row) => row === index ? { ...pair, [field]: value } : pair));
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 font-bold">
        <div>Item to Match</div>
        <div>Matching Item</div>
      </div>
      
      {pairs.map((pair, index) => (
        <div key={index} className="grid grid-cols-2 gap-4 items-center">
          <Input
            aria-label={`Pair ${index + 1}, left side`}
            value={pair.left}
            onChange={(e) => updatePair(index, 'left', e.target.value)}
            placeholder="Enter left item"
          />
          <div className="flex items-center gap-2">
            <Input
              aria-label={`Pair ${index + 1}, right side`}
              value={pair.right}
              onChange={(e) => updatePair(index, 'right', e.target.value)}
              placeholder="Enter right item"
            />
            <Button 
              type="button"
              variant="destructive" 
              size="sm"
              onClick={() => onChange(pairs.filter((_, row) => row !== index))}
              disabled={pairs.length <= 1}
              className="flex-shrink-0"
            >
              Remove
            </Button>
          </div>
        </div>
      ))}
      
      <div>
        <Button type="button" onClick={() => onChange([...pairs, { left: '', right: '' }])}>
          Add Pair
        </Button>
      </div>
    </div>
  );
}
