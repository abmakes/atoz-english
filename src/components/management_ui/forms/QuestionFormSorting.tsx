import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';

interface QuestionFormSortingProps {
  items: string[];
  onChange: (items: string[]) => void;
}

export function QuestionFormSorting({ 
  items,
  onChange,
}: QuestionFormSortingProps) {
  const [sentence, setSentence] = useState('');
  const sentenceWords = sentence.trim().split(/\s+/).filter(Boolean);

  const moveItem = (from: number, to: number) => {
    if (from === to) return;
    const reordered = [...items];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    onChange(reordered);
  };

  const handleDragEnd = (result: DropResult) => {
    if (result.destination) moveItem(result.source.index, result.destination.index);
  };

  return (
    <div className="space-y-4">
      {!items.some((item) => item.trim()) && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-sky-50 p-3">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">
            Start from a sentence
            <Input value={sentence} onChange={(event) => setSentence(event.target.value)} placeholder="My friends are playing outside." />
          </label>
          <Button type="button" variant="outline" disabled={sentenceWords.length < 2} onClick={() => {
            onChange(sentenceWords);
            setSentence('');
          }}>Split into words</Button>
        </div>
      )}
      <Label>Correct order</Label>
      <p className="text-sm text-slate-600">Use one word or phrase per row. Drag a row or use the arrows to reorder it.</p>
      
      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="sort-items">
          {(provided) => (
            <div
              {...provided.droppableProps}
              ref={provided.innerRef}
              className="space-y-2"
            >
              {items.map((item, index) => (
                <Draggable key={index} draggableId={`item-${index}`} index={index}>
                  {(provided) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.draggableProps}
                      className="flex items-center gap-1 sm:gap-2"
                    >
                      <span {...provided.dragHandleProps} className="hidden shrink-0 cursor-grab sm:block"><GripVertical size={18} /></span>
                      <span className="w-5 shrink-0 text-center text-sm">{index + 1}</span>
                      <Input
                        aria-label={`Word or phrase ${index + 1}`}
                        value={item}
                        onChange={(e) => onChange(items.map((word, row) => row === index ? e.target.value : word))}
                        placeholder="Word or phrase"
                      />
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Move row ${index + 1} up`} onClick={() => moveItem(index, index - 1)} disabled={index === 0}>
                        <ArrowUp size={16} />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Move row ${index + 1} down`} onClick={() => moveItem(index, index + 1)} disabled={index === items.length - 1}>
                        <ArrowDown size={16} />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-red-700" aria-label={`Remove row ${index + 1}`} onClick={() => onChange(items.filter((_, row) => row !== index))} disabled={items.length <= 2}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
      
      <Button type="button" variant="outline" onClick={() => onChange([...items, ''])}>Add a word or phrase</Button>
    </div>
  );
}
